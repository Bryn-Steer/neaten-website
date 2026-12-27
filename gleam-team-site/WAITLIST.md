# Gleam Team waiting list

Every "Join the waiting list" button points to `waiting-list.html`. With
JavaScript, `js/gleam-waitlist.js` opens the same form in a modal.

Both forms send the registration to **Web3Forms** (form "Gleam Team Waiting
List" in the Web3Forms dashboard), which emails it to the Gleam Team inbox
with the subject "Gleam Team — New Waiting List Registration". The visitor
stays on the page; the success message appears only once Web3Forms replies
`success: true`. Without JavaScript, the page form posts to Web3Forms
directly and Web3Forms redirects back to `waiting-list.html#waitlist-joined`.

Each email contains the name, email address (also set as reply-to), postcode,
service area, cleaning service, marketing consent (with the wording agreed to), registration
timestamp, the waiting list consent wording and version, and the page the
person joined from.

## Protection

- Validation in the browser: name, email, UK postcode (full or district), service.
- Spam: hidden `botcheck` box, minimum fill time, Web3Forms' advanced spam filter.
- In Web3Forms, the form only accepts submissions from the domains listed in
  Settings → Spam & Security → Restrict to Domains. **Every domain the site
  is served from must be listed** (currently `gleamteamz.com`,
  `www.gleamteamz.com` and `neaten-website.vercel.app`). A domain that is
  missing gets `HTTP 400 "Referer domain does not match the domain
  configured"` and nobody can join from it. This is what broke sign-ups on
  www.gleamteamz.com in December 2026. If the domain changes, update this
  list, the `redirect` field in `waiting-list.html` and `PRODUCTION` in
  `tools/check-waitlist.mjs`.
- No endpoint on the site stores registrations. This browser remembers (as a
  SHA-256 hash in localStorage) which emails have joined from it, and a repeat
  sign-up is told "You're already on the list" without sending a second
  email. Someone joining again from another device still produces a second
  email.

## What visitors see

- Postcodes are tidied as they're typed: `sy162ds` becomes `SY16 2DS`.
- Under the postcode, a hint says whether it's in the service area. A valid
  postcode outside Greater Manchester can still join and is told so; the
  email records it under "Service area" so the team can sort sign-ups.
- Failures say what went wrong (connection, service temporarily down, a
  problem on our side, too many tries) and keep everything typed. The browser
  console logs Web3Forms' own reason, without personal data, for debugging.

## Settings that live in Web3Forms

Recipient inbox, subject, sender name, allowed domains, spam level and data
retention (1 year) are under the form's **Settings**. The access key in
`js/gleam-waitlist.js` and `waiting-list.html` is public by design; it can
only send to the recipient set in Web3Forms.

## Changing the services or wording

The service list is in `js/gleam-waitlist.js` and `waiting-list.html`.
Run `node tools/check-waitlist.mjs` after editing. If you change the consent
wording on the site, update `CONSENT` in `js/gleam-waitlist.js` and bump its
version.
