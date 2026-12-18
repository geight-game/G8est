<?php
// Step 1: send the visitor to Steam to sign in. ?wishlist=1 records consent to read the wishlist.
define('G8EST', 1);
require __DIR__ . '/_lib.php';

$c = config();
start_session();
$state = bin2hex(random_bytes(16));
$_SESSION['steam_state'] = $state;
$_SESSION['steam_wishlist'] = ($_GET['wishlist'] ?? '') === '1';

$params = [
    'openid.ns' => 'http://specs.openid.net/auth/2.0',
    'openid.mode' => 'checkid_setup',
    'openid.return_to' => $c['site_url'] . '/api/steam/callback.php?state=' . $state,
    'openid.realm' => $c['site_url'] . '/',
    'openid.identity' => 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id' => 'http://specs.openid.net/auth/2.0/identifier_select',
];
header('Cache-Control: no-store');
header('Location: ' . $c['openid_url'] . '?' . http_build_query($params), true, 302);
