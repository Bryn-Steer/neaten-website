# Gleam Team waiting list (Supabase)

Every "Join the waiting list" button points to `waiting-list.html`. With
JavaScript, `js/neaten-waitlist.js` opens the same form in a modal. Both post to
`POST /api/waitlist` (`api/waitlist.js`), which validates the registration,
stores it in Supabase, and only then reports success. Without JavaScript the
form still works: the function redirects to `waiting-list.html#waitlist-joined`
(or `-already`, `-invalid`, `-error`).

## Database

`migrations/20261204000000_waitlist.sql` creates everything. Data lives in the
`private` schema, which Supabase's Data API does not expose; Row Level Security
is on with no policies, and the public `anon` / `authenticated` roles have no
access. The website reaches the data only through two functions that only the
server-side secret key (`service_role`) can call:

- `waitlist_join(...)` → `joined` or `already` (one registration per email, any capitalisation)
- `rate_limit_hit(key_hash, windows)` → 0, or seconds to wait

### `private.waitlist_registrations`

| Column | Notes |
|---|---|
| `created_at` | timestamp of joining (UTC) |
| `first_name`, `email` | email lower-cased, unique |
| `postcode`, `postcode_district` | e.g. `M20 2AB` / `M20`; a district alone is accepted |
| `service` | one of the eight options |
| `waitlist_consent_text`, `consent_version` | what the visitor agreed to |
| `marketing_consent`, `marketing_consent_text` | true only if the optional box was ticked |
| `source_page` | the page they joined from |

No IP addresses are stored. `private.rate_limit_hits` holds salted hashes and
timestamps only, deleted after a day.

## Spam and abuse protection

- Requests must come from the site's own origin (plus `NEATEN_ALLOWED_ORIGINS`).
- Hidden honeypot field and a 2.5-second minimum fill time.
- 5 attempts per 10 minutes and 20 per day per visitor, plus 1,000 a day site-wide.
- Every field is validated on the server, and again by database constraints.

## Managing the list (Supabase → SQL Editor)

```sql
-- How many people are waiting
select count(*) from private.waitlist_registrations;

-- Export (use the "Download CSV" button under the results)
select created_at, first_name, email, postcode, service, marketing_consent
from private.waitlist_registrations order by created_at;

-- Only people who agreed to news and offers
select first_name, email from private.waitlist_registrations where marketing_consent;

-- Find, or erase on request
select * from private.waitlist_registrations where email = lower('someone@example.com');
delete from private.waitlist_registrations where email = lower('someone@example.com');
```

Only email people about news and offers where `marketing_consent` is true, and
include an unsubscribe link in every message.

## Changing the services or wording

Services are listed in `api/_lib/waitlist.js`, `js/neaten-waitlist.js`,
`waiting-list.html` and the migration's check constraint (add a new migration
to change it). Run `node tools/check-waitlist.mjs` after editing. If you change
the consent wording on the site, update `CONSENT` in `api/_lib/waitlist.js` and
bump its version.
