<?php
// Checks that the waiting list's service options match in all three places:
// waitlist/config.php (what the server accepts), js/neaten-waitlist.js (the
// modal) and waiting-list.html (the page form).
//
//   php tools/check-waitlist.php

declare(strict_types=1);

$root = dirname(__DIR__);
$config = require $root . '/waitlist/config.php';
$server = $config['services'];

$js = (string) file_get_contents($root . '/js/neaten-waitlist.js');
preg_match('/var SERVICES = \[(.*?)\];/s', $js, $m);
preg_match_all('/"([^"]+)"/', $m[1] ?? '', $jsList);
$modal = $jsList[1];

$html = (string) file_get_contents($root . '/waiting-list.html');
preg_match('/<select name="service".*?<\/select>/s', $html, $sel);
preg_match_all('/<option value="([^"]+)">/', $sel[0] ?? '', $opts);
$page = array_map(static fn ($v) => html_entity_decode($v, ENT_QUOTES | ENT_HTML5), $opts[1]);

$ok = true;
foreach (['js/neaten-waitlist.js' => $modal, 'waiting-list.html' => $page] as $file => $list) {
    if ($list !== $server) {
        $ok = false;
        fwrite(STDERR, "MISMATCH in {$file}\n  server: " . implode(' | ', $server) . "\n  {$file}: " . implode(' | ', $list) . "\n");
    }
}
echo $ok ? "Waiting list services match in all three places (" . count($server) . " options).\n" : '';
exit($ok ? 0 : 1);
