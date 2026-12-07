# Gleam Team Assistant

The assistant on every page (`js/gleam-assistant.js`) sends the visitor's
short conversation to `POST /api/assistant` (`api/assistant.js`), a Vercel
serverless function. The function calls Claude with the official
`@anthropic-ai/sdk` package; the API key is a Vercel environment variable and
never reaches the browser.

## What it knows

`knowledge.md` is the only source the assistant answers from. Edit it, then run

    node tools/build.mjs

which refreshes the areas section and writes `api/_lib/knowledge.js` (the copy
bundled with the function). Commit both. Links in replies are limited to links
written in `knowledge.md`; anything else is turned into plain text.

## Settings (Vercel environment variables)

| Variable | |
|---|---|
| `ANTHROPIC_API_KEY` | required |
| `GLEAM_ASSISTANT_MODEL` | default `claude-opus-5-5` |
| `GLEAM_ASSISTANT_EFFORT` | default `low` |
| `GLEAM_ASSISTANT_DAILY_LIMIT` | site-wide replies per rolling 24 hours, default 100 (1–1000; anything else means 100) |

Server-side refusal fallbacks are on. The four suggested questions are answered
from verified text in the widget, without calling Claude. Without a key, if
Anthropic is unavailable or the daily cap is reached, the widget shows helpful
links instead.

## Protection

- Only requests from the site's own pages, with the assistant's header.
- Scope: the instructions in `api/_lib/assistant.js` limit replies to Gleam Team,
  its services, areas and the waiting list, and forbid guessing prices,
  availability or launch dates. Links in replies must appear in `knowledge.md`.
- Messages are limited to 400 characters; history to 6 messages / 3,000 characters.
- Replies are capped at 1,024 output tokens (including any thinking) and asked to
  stay under 80 words. The instructions and knowledge are prompt-cached.
- Rate limits: 4 a minute, 12 an hour, 25 a day per visitor, plus the site-wide
  daily cap. Counters are hashed and stored in Supabase (`rate_limit_hit`), and
  expire after a day. If Supabase can't be reached, the assistant refuses rather
  than running without limits.
- Each reply logs its token counts (never the conversation) in the Vercel logs.
- Conversations are not stored or logged.
