# Gleam Team waiting list

Every "Join the waiting list" button on the website points to `waiting-list.html`.
With JavaScript, `js/neaten-waitlist.js` opens the same form in a modal instead.
Both post to `waitlist.php`, which validates the registration, stores it, and only
then reports success. Without JavaScript the form still works: `waitlist.php`
redirects back to `waiting-list.html#waitlist-joined` (or `-already`, `-invalid`, `-error`).

## What is stored

One SQLite table, `registrations`:

| Column | Notes |
|---|---|
| `created_at` | UTC timestamp, ISO 8601 |
| `first_name`, `email` | email is lower-cased and unique: the same address can only join once |
| `postcode`, `postcode_district` | normalised, e.g. `M20 2AB` / `M20`; a district on its own is accepted |
| `service` | one of the options in `config.php` |
| `waitlist_consent_text`, `consent_version` | what the visitor agreed to |
| `marketing_consent`, `marketing_consent_text` | 1 only if the optional box was ticked |
| `source_page` | the page they joined from |

No IP address is stored with a registration. A separate `attempts` table holds
hashed visitor keys and timestamps for rate limiting; rows expire after a day.

## Spam and abuse protection

- Requests must come from the site's own origin (`NEATEN_ALLOWED_ORIGINS` to override).
- Hidden honeypot field, and a minimum time to complete the form (2.5 seconds).
- Rate limits: 5 attempts per 10 minutes and 20 per day per visitor, plus a site-wide daily cap.
- Server-side validation of every field, whatever the browser sends.

## Setup before going live

Set these as environment variables, or copy `secrets.example.php` to `secrets.php`:

- `NEATEN_WAITLIST_SALT` (required): a long random string for hashing IPs.
- `NEATEN_WAITLIST_DB` (strongly recommended): a path **outside** the public web folder.
  The default, `waitlist/storage/waitlist.sqlite`, is blocked by `.htaccess` on
  Apache, but outside-the-web-root is safer, and essential on Nginx or any host
  that ignores `.htaccess`.
- `NEATEN_WAITLIST_NOTIFY_TO` / `NEATEN_WAITLIST_NOTIFY_FROM` (optional): email the
  team on each sign-up. The registration is stored first; a failed email never
  changes the visitor's result.
- `NEATEN_CLIENT_IP_HEADER` (behind Cloudflare or a proxy): e.g. `HTTP_CF_CONNECTING_IP`.

The PHP user must be able to write to the database's folder. PHP needs `pdo_sqlite`.

## Managing the list

```
php waitlist/manage.php count
php waitlist/manage.php export > waitlist.csv
php waitlist/manage.php export --marketing > news.csv   # only people who opted in
php waitlist/manage.php find someone@example.com
php waitlist/manage.php remove someone@example.com      # erasure requests
```

To send launch emails, import the export into an email platform. Only email
people about news and offers if `marketing_consent` is 1, and include an
unsubscribe link in every message.

## Changing the services or wording

The service options live in three places: `config.php`, `js/neaten-waitlist.js`
and `waiting-list.html`. Run `php tools/check-waitlist.php` after editing.
If you change the consent wording on the site, update it in `config.php` and bump
`consent_version`.
