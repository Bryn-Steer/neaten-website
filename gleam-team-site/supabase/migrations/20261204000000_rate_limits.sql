-- Gleam Team: rate limiting for the website assistant (/api/assistant).
--
-- Run this once in the Gleam Team Supabase project (SQL Editor, or
-- `supabase db push`).
--
--   * The table lives in a `private` schema, which Supabase's Data API does
--     not expose. Row Level Security is also enabled, with no policies, so
--     the public `anon` and `authenticated` roles can read or write nothing.
--   * The website reaches it only through one SECURITY DEFINER function,
--     executable by `service_role` alone (the server-side secret key held in
--     Vercel's environment variables, never in the browser).
--   * No IP addresses or messages are stored: only salted hashes of visitor
--     keys and timestamps, deleted after a day.
--
-- Waiting list registrations are not stored here: they are delivered by
-- Web3Forms to the Gleam Team inbox.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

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
  now_ts     timestamptz;
begin
  if p_key_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid key hash';
  end if;
  if jsonb_typeof(p_windows) <> 'array' or jsonb_array_length(p_windows) = 0 then
    raise exception 'invalid windows';
  end if;

  -- Serialise concurrent hits on the same key.
  perform pg_advisory_xact_lock(hashtextextended(p_key_hash, 0));
  now_ts := clock_timestamp();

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

-- Only the server (service_role) may call this. Supabase grants EXECUTE on
-- new public functions to anon and authenticated by default, so revoke both.
revoke all on function public.rate_limit_hit(text, jsonb) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, jsonb) to service_role;
