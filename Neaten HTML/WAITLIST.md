# Gleam Team waiting list

Every "Join the waiting list" button points to `waiting-list.html`. With
JavaScript, `js/neaten-waitlist.js` opens the same form in a modal.

Both forms send the registration to **Web3Forms** (form "Gleam Team Waiting
List" in the Web3Forms dashboard), which emails it to the Gleam Team inbox
with the subject "Gleam Team — New Waiting List Registration". The visitor
stays on the page; the success message appears only once Web3Forms replies
`success: true`. Without JavaScript, the page form posts to Web3Forms
directly and Web3Forms redirects back to `waiting-list.html#waitlist-joined`.

Each email contains the name, email address (also set as reply-to), postcode,
cleaning service, marketing consent (with the wording agreed to), registration
timestamp, the waiting list consent wording and version, and the page the
person joined from.

## Protection

- Validation in the browser: name, email, UK postcode (full or district), service.
- Spam: hidden `botcheck` box, minimum fill time, Web3Forms' advanced spam filter.
- In Web3Forms, the form only accepts submissions from the site's domain
  (Settings → Spam & Security → Restrict to Domains). Update this if the
  domain changes.
- No endpoint on the site stores registrations or says whether an email is
  already registered. If someone joins twice, the inbox gets two emails.

## Settings that live in Web3Forms

Recipient inbox, subject, sender name, allowed domains, spam level and data
retention (1 year) are under the form's **Settings**. The access key in
`js/neaten-waitlist.js` and `waiting-list.html` is public by design; it can
only send to the recipient set in Web3Forms.

## Changing the services or wording

The service list is in `js/neaten-waitlist.js` and `waiting-list.html`.
Run `node tools/check-waitlist.mjs` after editing. If you change the consent
wording on the site, update `CONSENT` in `js/neaten-waitlist.js` and bump its
version.
