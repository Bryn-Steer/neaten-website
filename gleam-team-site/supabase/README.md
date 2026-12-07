# Supabase (Gleam Team project)

Used only by the website assistant (`/api/assistant`) to enforce rate limits,
so one visitor, or the site as a whole, can't use up the free AI allowance.
Waiting list registrations are **not** stored here; they go to Web3Forms
(see `WAITLIST.md`).

`migrations/20261204000000_rate_limits.sql` creates:

- `private.rate_limit_hits`: salted hashes of visitor keys and timestamps,
  deleted after a day. No IP addresses or messages.
- `public.rate_limit_hit(key_hash, windows)`: records a hit, or returns the
  seconds to wait.

The table is in a `private` schema that the Data API doesn't expose; RLS is on
with no policies; `anon` and `authenticated` have no access; only
`service_role` (the server-side secret key in Vercel) may call the function.

## Setup

1. supabase.com/dashboard → **New project**, in a separate Gleam Team
   organisation or project (never a client's). Region: **West EU (London)**.
   Free plan. Store the database password in your password manager.
2. **SQL Editor** → New query → paste the migration file → **Run**
   ("Success. No rows returned").
3. **Project Settings → API Keys** → copy the project URL and a **secret** key
   (`sb_secret_…`). Never use the secret key in the browser.
4. In Vercel, add `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (see `.env.example`).

Free projects pause after about a week without activity. While paused, the
assistant shows its built-in answers instead of AI replies; restore the
project from the dashboard.
