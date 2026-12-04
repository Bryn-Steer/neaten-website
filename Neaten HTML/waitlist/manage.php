<?php
// Gleam Team waiting list: command-line tools for the site owner.
// Never reachable from the web (waitlist/.htaccess denies the folder, and
// this script refuses to run outside the command line).
//
//   php waitlist/manage.php count
//   php waitlist/manage.php export > waitlist.csv          everyone, with consent records
//   php waitlist/manage.php export --marketing > news.csv  only people who opted in to marketing
//   php waitlist/manage.php find someone@example.com
//   php waitlist/manage.php remove someone@example.com     erase on request

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require __DIR__ . '/Waitlist.php';
$config = require __DIR__ . '/config.php';
$db = (new Neaten\Waitlist\Waitlist($config))->db();

$command = $argv[1] ?? '';
$arg = $argv[2] ?? '';

switch ($command) {
    case 'count':
        $total = (int) $db->query('SELECT COUNT(*) FROM registrations')->fetchColumn();
        $marketing = (int) $db->query('SELECT COUNT(*) FROM registrations WHERE marketing_consent = 1')->fetchColumn();
        echo "Registrations: {$total}\nOpted in to marketing: {$marketing}\n";
        foreach ($db->query('SELECT service, COUNT(*) AS n FROM registrations GROUP BY service ORDER BY n DESC') as $row) {
            echo "  {$row['service']}: {$row['n']}\n";
        }
        break;

    case 'export':
        $sql = 'SELECT * FROM registrations' . ($arg === '--marketing' ? ' WHERE marketing_consent = 1' : '') . ' ORDER BY id';
        $out = fopen('php://stdout', 'w');
        $first = true;
        foreach ($db->query($sql) as $row) {
            if ($first) {
                fputcsv($out, array_keys($row), ',', '"', '');
                $first = false;
            }
            // Guard against spreadsheet formula injection.
            $row = array_map(static fn ($v) => is_string($v) && preg_match('/^[=+\-@\t\r]/', $v) ? "'" . $v : $v, $row);
            fputcsv($out, $row, ',', '"', '');
        }
        break;

    case 'find':
    case 'remove':
        if ($arg === '') {
            fwrite(STDERR, "Usage: php waitlist/manage.php {$command} someone@example.com\n");
            exit(1);
        }
        $email = mb_strtolower(trim($arg));
        if ($command === 'find') {
            $q = $db->prepare('SELECT * FROM registrations WHERE email = ?');
            $q->execute([$email]);
            $row = $q->fetch();
            echo $row ? print_r($row, true) : "Not on the waiting list.\n";
        } else {
            $q = $db->prepare('DELETE FROM registrations WHERE email = ?');
            $q->execute([$email]);
            echo $q->rowCount() ? "Removed.\n" : "Not on the waiting list.\n";
        }
        break;

    default:
        fwrite(STDERR, "Commands: count | export [--marketing] | find <email> | remove <email>\n");
        exit(1);
}
