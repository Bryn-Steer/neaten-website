<?php
// Gleam Team waiting list endpoint.
// Validates a registration, stores it, and only then reports success.
// JavaScript requests get JSON; a plain form post (no JavaScript) is
// redirected back to waiting-list.html with the result in the URL fragment.
// Setup and data handling: see waitlist/README.md.

declare(strict_types=1);

use Neaten\Waitlist\Waitlist;

require __DIR__ . '/waitlist/Waitlist.php';
$config = require __DIR__ . '/waitlist/config.php';

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');

$wantsJson = ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') === 'XMLHttpRequest'
    || str_contains((string) ($_SERVER['HTTP_ACCEPT'] ?? ''), 'application/json');

/**
 * @param 'joined'|'already'|'invalid'|'rate_limited'|'rejected'|'error' $status
 * @param array<string,string> $errors
 */
function respond(int $code, string $status, array $errors = []): never
{
    global $wantsJson;

    if (!$wantsJson) {
        $base = rtrim(str_replace('\\', '/', dirname((string) ($_SERVER['SCRIPT_NAME'] ?? '/'))), '/');
        $result = in_array($status, ['joined', 'already', 'invalid'], true) ? $status : 'error';
        // Someone simply opening this URL is sent to the page, without an error.
        $fragment = $code === 405 ? '' : '#waitlist-' . $result;
        header('Location: ' . $base . '/waiting-list.html' . $fragment, true, 303);
        exit;
    }

    http_response_code($code);
    header('Content-Type: application/json; charset=UTF-8');
    $body = ['status' => $status];
    if ($errors) {
        $body['errors'] = $errors;
    }
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    respond(405, 'error');
}

// Only accept submissions made from this website's own pages.
$host = strtolower((string) ($_SERVER['HTTP_HOST'] ?? ''));
$allowedOrigins = $config['allowed_origins'] ?: ['https://' . $host, 'http://' . $host];
$origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
if ($origin === '' && !empty($_SERVER['HTTP_REFERER'])) {
    $parts = parse_url((string) $_SERVER['HTTP_REFERER']);
    $origin = ($parts['scheme'] ?? '') . '://' . ($parts['host'] ?? '') . (isset($parts['port']) ? ':' . $parts['port'] : '');
}
if (!in_array(strtolower($origin), array_map('strtolower', $allowedOrigins), true)) {
    respond(403, 'rejected');
}

if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > $config['max_body_bytes']) {
    respond(413, 'rejected');
}

// Spam traps: a hidden field people never fill, and a minimum time to
// complete the form (measured by the page; absent when JavaScript is off).
if (!empty($_POST['website'])) {
    respond(400, 'rejected');
}
$elapsed = $_POST['elapsed'] ?? null;
if (is_string($elapsed) && $elapsed !== '' && ctype_digit($elapsed) && (int) $elapsed < $config['min_fill_ms']) {
    respond(400, 'rejected');
}

try {
    $waitlist = new Waitlist($config);

    $ipHeader = $config['client_ip_header'];
    $ip = ($ipHeader && !empty($_SERVER[$ipHeader]))
        ? trim(explode(',', (string) $_SERVER[$ipHeader])[0])
        : (string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown');

    $wait = $waitlist->hit('visitor:' . $ip, $config['visitor_limits']);
    if ($wait === 0 && $config['daily_limit'] > 0) {
        $wait = $waitlist->hit('site', [[$config['daily_limit'], 86400]]);
    }
    if ($wait > 0) {
        header('Retry-After: ' . $wait);
        respond(429, 'rate_limited');
    }

    [$clean, $errors] = $waitlist->validate($_POST);
    if ($errors) {
        respond(422, 'invalid', $errors);
    }

    $status = $waitlist->register($clean);
} catch (\Throwable $e) {
    error_log('Gleam Team waiting list: ' . get_class($e) . ': ' . $e->getMessage());
    respond(503, 'error');
}

// Stored. An optional heads-up to the team must never change the outcome.
if ($status === 'joined' && $config['notify_to'] && $config['notify_from']) {
    $body = "Someone has joined the Gleam Team waiting list.\n\n"
        . 'First name: ' . $clean['first_name'] . "\n"
        . 'Email: ' . $clean['email'] . "\n"
        . 'Postcode: ' . $clean['postcode'] . "\n"
        . 'Service: ' . $clean['service'] . "\n"
        . 'Marketing emails: ' . ($clean['marketing'] ? 'Yes' : 'No') . "\n"
        . 'Joined: ' . gmdate('j M Y, H:i') . " UTC\n";
    $headers = [
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'From: Gleam Team Website <' . $config['notify_from'] . '>',
    ];
    if (!@mail((string) $config['notify_to'], 'New waiting list sign-up | Gleam Team', $body, implode("\r\n", $headers))) {
        error_log('Gleam Team waiting list: notification email could not be sent (registration was stored).');
    }
}

respond(200, $status);
