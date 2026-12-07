# Gleam Team Assistant

The assistant on every page (`js/gleam-assistant.js`) sends the visitor's
short conversation to `POST /api/assistant` (`api/assistant.js`), a Vercel
serverless function. The function calls **Cloudflare Workers AI** on the free
plan through its REST API (plain `fetch`, no SDK). The Cloudflare credentials
are Vercel environment variables and never reach the browser.

## What it knows

`knowledge.md` is the only source the assistant answers from. Edit it, then run

    node tools/build.mjs

which refreshes the areas section and writes `api/_lib/knowledge.js` (the copy
bundled with the function). Commit both. Before each request the text is
compacted (comments, bold markers and repeated link labels removed) to save
tokens. Links in replies are limited to links written in `knowledge.md`;
anything else is turned into plain text.

## Settings (Vercel environment variables)

| Variable | |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | required for AI replies (32 hex characters) |
| `CLOUDFLARE_API_TOKEN` | required for AI replies; a token made from the "Workers AI" template (Workers AI Read + Edit, this account only) |
| `GLEAM_ASSISTANT_MODEL` | default `@cf/google/gemma-4-26b-a4b-it` (thinking off); the alternative is `@cf/meta/llama-3.2-11b-vision-instruct`, which only works after someone accepts Meta's Llama 3.2 Community License for the Cloudflare account (until then every reply falls back to verified answers). Anything else falls back to the default. (`llama-3.1-8b-instruct-fp8-fast` was evaluated but has been removed from Workers AI.) |
| `GLEAM_ASSISTANT_DAILY_LIMIT` | site-wide AI replies per rolling 24 hours, default 100 (1–1000; anything else means 100) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `GLEAM_HASH_SALT` | rate limits (see `supabase/README.md`) |

## Cost: £0

- The Cloudflare account stays on the **Workers Free** plan: 10,000 Neurons a
  day, reset at 00:00 UTC. A free account can't be billed; when the allowance
  is used up, requests fail and the assistant switches to verified answers.
- There is no paid fallback provider. Whenever the AI isn't used, the reply
  comes from `api/_lib/fallback.js` (verified answers chosen by topic).
- The four suggested questions are answered in the browser from verified
  text, with no request to the server.
- Replies are capped at 300 tokens and asked to stay under 80 words.
- Measured on the preview (Gemma 4, thinking off): about 3,670 input and
  40–90 output tokens per reply, roughly 35 Neurons. 100 replies a day is
  about 3,500 Neurons, a third of the free allowance.
- Each AI reply logs its token counts (never the conversation) in the Vercel logs.

## Protection

- Only requests from the site's own pages, with the assistant's header.
- Scope: the rules in `api/_lib/assistant.js` limit replies to Gleam Team,
  its services, areas and the waiting list, and forbid guessing prices,
  availability or launch dates. As a second check, any AI reply that mentions
  a price or a date/timeframe is replaced with the verified answer.
- Before anything is sent to Cloudflare, email addresses, phone numbers and
  long numbers are removed, and full postcodes are cut to their first part.
- Messages are limited to 400 characters; history to 6 messages / 3,000 characters.
- Rate limits: 4 a minute, 12 an hour, 25 a day per visitor, plus the site-wide
  daily cap on AI replies. Counters are hashed and stored in Supabase
  (`rate_limit_hit`) and expire after a day. If Supabase can't be reached,
  the assistant answers from verified replies only (no AI calls).
- Provider errors are logged on the server; visitors only ever see a reply.
- Conversations are not stored or logged.
