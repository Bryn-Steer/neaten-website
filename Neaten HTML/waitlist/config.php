<?php
// Gleam Team waiting list settings.
// Secrets are never written here: they come from environment variables, or
// from waitlist/secrets.php (not committed, and blocked from the web).

declare(strict_types=1);

$secrets = is_file(__DIR__ . '/secrets.php') ? (array) require __DIR__ . '/secrets.php' : [];

$env = static function (string $key, ?string $default = null) use ($secrets): ?string {
    $value = getenv($key);
    if ($value === false || $value === '') {
        $value = $_SERVER[$key] ?? $_ENV[$key] ?? $secrets[$key] ?? null;
    }
    return ($value === null || $value === '') ? $default : (string) $value;
};

$list = static function (?string $value): array {
    return array_values(array_filter(array_map('trim', explode(',', (string) $value))));
};

return [
    // Where registrations are stored (SQLite). Best practice in production is
    // a path OUTSIDE the public web folder, e.g. /home/account/gleam-data/waitlist.sqlite.
    // The default lives in waitlist/storage/, which .htaccess blocks from the web.
    'database' => $env('NEATEN_WAITLIST_DB', __DIR__ . '/storage/waitlist.sqlite'),

    // Secret used to hash visitor IP addresses for rate limiting. Set a long
    // random value in production; the fallback is stable but not secret.
    'hash_salt' => $env('NEATEN_WAITLIST_SALT', hash('sha256', __DIR__ . php_uname('n'))),

    // Optional: email the team when someone joins. Leave unset to only store.
    // NOTIFY_FROM must be an address your host is allowed to send from.
    'notify_to' => $env('NEATEN_WAITLIST_NOTIFY_TO'),
    'notify_from' => $env('NEATEN_WAITLIST_NOTIFY_FROM'),

    // Requests are accepted only from these origins. Empty = this site's own host.
    // Shared with the assistant.
    'allowed_origins' => $list($env('NEATEN_ALLOWED_ORIGINS')),

    // Set when the site sits behind a proxy/CDN, e.g. HTTP_CF_CONNECTING_IP for Cloudflare.
    'client_ip_header' => $env('NEATEN_CLIENT_IP_HEADER'),

    // Abuse protection: [attempts, seconds] per visitor, and a site-wide daily cap.
    'visitor_limits' => [[5, 600], [20, 86400]],
    'daily_limit' => (int) $env('NEATEN_WAITLIST_DAILY_LIMIT', '1000'),

    // Forms filled faster than this (milliseconds) are treated as automated.
    'min_fill_ms' => 2500,
    'max_body_bytes' => 8000,

    // Keep in step with the service lists in waiting-list.html and
    // js/neaten-waitlist.js (tools/check-waitlist.php verifies this).
    'services' => [
        'Regular Domestic Cleaning',
        'Deep Cleaning',
        'Move-In & Move-Out Cleaning',
        'Office Cleaning',
        'Communal Area Cleaning',
        'Scheduled Commercial Cleaning',
        'Airbnb & Short-Term Rental Cleaning',
        'Not sure yet',
    ],

    // Consent wording, stored with every registration as the record of what
    // the visitor agreed to. If you change the wording on the site, change it
    // here and bump the version.
    'consent_version' => '2026-12-04',
    'waitlist_consent_text' => 'Joined the Gleam Team waiting list to be emailed about our launch and when bookings open.',
    'marketing_consent_text' => 'I’d also like to receive occasional news and offers from Gleam Team by email. I can unsubscribe at any time.',
];
