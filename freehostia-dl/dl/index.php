<?php
declare(strict_types=1);

/**
 * Freehostia /dl/ companion redirector -> wolfconfig.com (Cloudflare Pages + KV CDN)
 * Upload into Freehostia public_html/dl/ (or wolfconfig.com/dl/) so direct file links
 * never hit Freehostia bandwidth/disk/cURL limits.
 */
$base = 'https://key-server.wolfconfig.com';

$rawReq = trim((string) ($_GET['f'] ?? ''), '/');
if ($rawReq === '' || $rawReq === 'index.php') {
    $uriPath = (string) parse_url((string) ($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH);
    $sub = preg_replace('#^/dl/?#i', '', $uriPath);
    $rawReq = trim((string) $sub, '/');
}

$name = ($rawReq === '' || strcasecmp($rawReq, 'index.php') === 0) ? 'apk' : basename($rawReq);
$map = [
    'apk'        => $base . '/launcher/download/apk',
    'dex'        => $base . '/launcher/download/dex',
    'plugin.dex' => $base . '/launcher/download/dex',
    'pak'        => $base . '/launcher/download/pak',
    'pak32'      => $base . '/launcher/download/pak32',
    'lua'        => $base . '/launcher/download/lua',
];

$target = $map[strtolower($name)] ?? ($base . '/dl/' . rawurlencode($name));
header('HTTP/1.1 302 Found');
header('Location: ' . $target);
header('Cache-Control: no-store, no-cache, must-revalidate');
header('Access-Control-Allow-Origin: *');
exit;
