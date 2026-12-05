# Gleam Team Assistant

The assistant on every page (`js/neaten-assistant.js`) sends the visitor's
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
| `NEATEN_ASSISTANT_MODEL` | default `claude-opus-5-5` |
| `NEATEN_ASSISTANT_EFFORT` | default `low` |
| `NEATEN_ASSISTANT_DAILY_LIMIT` | site-wide replies per day, default 1500 |

Server-side refusal fallbacks are on. Without a key, or if Anthropic is
unavailable, the widget shows its built-in answers and links instead.

## Protection

- Only requests from the site's own pages, with the assistant's header.
- Messages are limited to 600 characters; history to 12 messages / 8,000 characters.
- Rate limits: 8 a minute, 30 an hour, 80 a day per visitor, plus the daily cap.
  Counters are hashed and stored in Supabase (`rate_limit_hit`), and expire after a day.
- Conversations are not stored or logged.
