<?php
// Optional: for hosts where you can't set environment variables.
// Copy to secrets.php (never commit it) and fill in your values.
// Environment variables, when set, take priority over this file.

return [
    // A long random string, e.g. the output of: php -r "echo bin2hex(random_bytes(32));"
    'NEATEN_WAITLIST_SALT' => '',

    // Recommended: store registrations outside the public web folder.
    // 'NEATEN_WAITLIST_DB' => '/home/ACCOUNT/gleam-data/waitlist.sqlite',

    // Optional: email the team on each new sign-up.
    // 'NEATEN_WAITLIST_NOTIFY_TO' => 'team@your-domain',
    // 'NEATEN_WAITLIST_NOTIFY_FROM' => 'website@your-domain',
];
