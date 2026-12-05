-- Gleam Team: waiting list and rate limiting.
--
-- Run this once in the Gleam Team Supabase project (SQL Editor, or
-- `supabase db push`). It is safe to read top to bottom:
--
--   * The data lives in a `private` schema, which Supabase's Data API does
--     not expose. Row Level Security is also enabled on every table, with no
--     policies, so even if the schema were exposed, the public `anon` and
--     `authenticated` roles could read or write nothing.
--   * The website reaches the data only through two SECURITY DEFINER
--     functions, executable by `service_role` alone (the server-side secret
--     key held in Vercel's environment variables, never in the browser).
--   * No IP addresses are stored. Rate limiting keeps only salted hashes of
--     visitor keys and timestamps, and those expire after a day.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Registrations
-- ---------------------------------------------------------------------------

create table if not exists private.waitlist_registrations (
  id                      bigint generated always as identity primary key,
  created_at              timestamptz not null default now(),
  first_name              text not null check (char_length(first_name) between 1 and 50),
  email                   text not null check (char_length(email) between 3 and 254 and email = lower(email) and position('@' in email) > 1),
  postcode                text not null check (postcode ~ '^[A-Z]{1,2}[0-9][A-Z0-9]?( [0-9][A-Z]{2})?$'),
  postcode_district       text not null check (postcode_district ~ '^[A-Z]{1,2}[0-9][A-Z0-9]?$'),
  service                 text not null check (service in (
                            'Regular Domestic Cleaning',
                            'Deep Cleaning',
                            'Move-In & Move-Out Cleaning',
                            'Office Cleaning',
                            'Communal Area Cleaning',
                            'Scheduled Commercial Cleaning',
                            'Airbnb & Short-Term Rental Cleaning',
                            'Not sure yet')),
  -- Consent record: exactly what the visitor agreed to, and when (created_at).
  waitlist_consent_text   text not null check (char_length(waitlist_consent_text) between 1 and 500),
  marketing_consent       boolean not null default false,
  marketing_consent_text  text check (char_length(marketing_consent_text) <= 500),
  consent_version         text not null check (char_length(consent_version) between 1 and 40),
  source_page             text check (source_page ~ '^/[A-Za-z0-9/._-]{0,160}$'),
  constraint marketing_text_matches_consent
    check ((marketing_consent and marketing_consent_text is not null)
        or (not marketing_consent and marketing_consent_text is null))
);

-- One registration per address, whatever the capitalisation.
create unique index if not exists waitlist_registrations_email_key
  on private.waitlist_registrations (lower(email));

alter table private.waitlist_registrations enable row level security;
revoke all on private.waitlist_registrations from public, anon, authenticated;

comment on table private.waitlist_registrations is
  'Gleam Team waiting list. Personal data: handle under the privacy policy. Only email about news and offers where marketing_consent is true.';

-- ---------------------------------------------------------------------------
-- Rate limiting (hashed keys and timestamps only)
-- ---------------------------------------------------------------------------

create table if not exists private.rate_limit_hits (
  key_hash  text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  hit_at    timestamptz not null default now()
);

create index if not exists rate_limit_hits_key_time on private.rate_limit_hits (key_hash, hit_at desc);
create index if not exists rate_limit_hits_time on private.rate_limit_hits (hit_at);

alter table private.rate_limit_hits enable row level security;
revoke all on private.rate_limit_hits from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- waitlist_join: store a registration that the server has already validated.
-- Returns 'joined', or 'already' when the email address is on the list.
-- ---------------------------------------------------------------------------

create or replace function public.waitlist_join(
  p_first_name             text,
  p_email                  text,
  p_postcode               text,
  p_postcode_district      text,
  p_service                text,
  p_waitlist_consent_text  text,
  p_marketing_consent      boolean,
  p_marketing_consent_text text,
  p_consent_version        text,
  p_source_page            text
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted bigint;
begin
  insert into private.waitlist_registrations (
    first_name, email, postcode, postcode_district, service,
    waitlist_consent_text, marketing_consent, marketing_consent_text,
    consent_version, source_page
  ) values (
    p_first_name, lower(p_email), p_postcode, p_postcode_district, p_service,
    p_waitlist_consent_text, coalesce(p_marketing_consent, false),
    case when coalesce(p_marketing_consent, false) then p_marketing_consent_text end,
    p_consent_version, nullif(p_source_page, '')
  )
  on conflict ((lower(email))) do nothing
  returning id into inserted;

  return case when inserted is null then 'already' else 'joined' end;
end;
$$;

-- ---------------------------------------------------------------------------
-- rate_limit_hit: sliding-window limiter.
-- p_windows is a JSON array of [limit, seconds] pairs, e.g. [[5,600],[20,86400]].
-- Records the hit and returns 0 when allowed; otherwise returns the number of
-- seconds until the next hit would be allowed, and records nothing.
-- ---------------------------------------------------------------------------

create or replace function public.rate_limit_hit(p_key_hash text, p_windows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  w          jsonb;
  lim        integer;
  secs       integer;
  oldest     timestamptz;
  now_ts     timestamptz := clock_timestamp();
begin
  if p_key_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid key hash';
  end if;
  if jsonb_typeof(p_windows) <> 'array' or jsonb_array_length(p_windows) = 0 then
    raise exception 'invalid windows';
  end if;

  -- Serialise concurrent hits on the same key.
  perform pg_advisory_xact_lock(hashtextextended(p_key_hash, 0));

  -- Keep the table small: nothing older than a day is ever needed.
  delete from private.rate_limit_hits where hit_at <= now_ts - interval '1 day';

  for w in select value from jsonb_array_elements(p_windows) loop
    lim  := (w->>0)::integer;
    secs := (w->>1)::integer;
    if lim is null or secs is null or lim < 1 or secs < 1 or secs > 86400 then
      raise exception 'invalid window';
    end if;

    select hit_at into oldest
      from private.rate_limit_hits
     where key_hash = p_key_hash and hit_at > now_ts - make_interval(secs => secs)
     order by hit_at desc
     offset lim - 1 limit 1;

    if oldest is not null then
      return greatest(1, ceil(extract(epoch from (oldest + make_interval(secs => secs) - now_ts)))::integer);
    end if;
  end loop;

  insert into private.rate_limit_hits (key_hash, hit_at) values (p_key_hash, now_ts);
  return 0;
end;
$$;

-- Only the server (service_role) may call these. Supabase grants EXECUTE on
-- new public functions to anon and authenticated by default, so revoke both.
revoke all on function public.waitlist_join(text, text, text, text, text, text, boolean, text, text, text) from public, anon, authenticated;
revoke all on function public.rate_limit_hit(text, jsonb) from public, anon, authenticated;
grant execute on function public.waitlist_join(text, text, text, text, text, text, boolean, text, text, text) to service_role;
grant execute on function public.rate_limit_hit(text, jsonb) to service_role;
