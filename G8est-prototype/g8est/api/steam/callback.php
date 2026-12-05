<?php
// Step 2: Steam sends the visitor back here. Check the answer with Steam itself, then store the account.
define('G8EST', 1);
require __DIR__ . '/_lib.php';

$c = config();
start_session();

function back(string $result): never {
    header('Cache-Control: no-store');
    header('Location: ' . config()['site_url'] . '/#steam=' . $result, true, 302);
    exit;
}

$state = $_SESSION['steam_state'] ?? '';
unset($_SESSION['steam_state']);
if ($state === '' || !hash_equals($state, (string) ($_GET['state'] ?? ''))) back('expired');
$mode = $_GET['openid_mode'] ?? '';
if ($mode !== 'id_res') back($mode === 'cancel' ? 'cancelled' : 'error');

// PHP turns the dots in openid.* names into underscores; rebuild them from the raw query string.
$q = [];
foreach (explode('&', $_SERVER['QUERY_STRING'] ?? '') as $pair) {
    [$k, $v] = array_map('urldecode', array_pad(explode('=', $pair, 2), 2, ''));
    if (str_starts_with($k, 'openid.')) $q[$k] = $v;
}
if (($q['openid.return_to'] ?? '') !== $c['site_url'] . '/api/steam/callback.php?state=' . $state) back('error');
if (($q['openid.op_endpoint'] ?? '') !== $c['openid_url']) back('error');
if (!preg_match(STEAM_ID_RE, $q['openid.claimed_id'] ?? '', $m)) back('error');
$steamid = $m[1];

// Ask Steam whether it really signed this answer.
$check = $q;
$check['openid.mode'] = 'check_authentication';
[$code, $body] = http($c['openid_url'], $check);
if ($code !== 200 || !preg_match('/^is_valid\s*:\s*true\s*$/m', $body)) back('error');

$wishlist = !empty($_SESSION['steam_wishlist']);
unset($_SESSION['steam_wishlist']);
$profile = fetch_profile($steamid) ?? ['persona_name' => null, 'avatar_url' => null, 'profile_url' => null, 'profile_public' => null];

$t = now();
db()->prepare('INSERT INTO steam_accounts (steamid, persona_name, avatar_url, profile_url, profile_public, wishlist_consent, linked_at, last_login_at)
               VALUES (:id, :n, :a, :u, :p, :w, :t, :t)
               ON CONFLICT(steamid) DO UPDATE SET persona_name = :n, avatar_url = :a, profile_url = :u, profile_public = :p,
                 wishlist_consent = :w, last_login_at = :t')
    ->execute([':id' => $steamid, ':n' => $profile['persona_name'], ':a' => $profile['avatar_url'],
               ':u' => $profile['profile_url'], ':p' => $profile['profile_public'], ':w' => (int) $wishlist, ':t' => $t]);
if ($wishlist) {
    refresh_wishlist($steamid);
} else {
    db()->prepare('UPDATE steam_accounts SET wishlist_json = NULL, wishlist_status = NULL, wishlist_fetched_at = NULL WHERE steamid = ?')->execute([$steamid]);
}

session_regenerate_id(true);
$_SESSION['steamid'] = $steamid;
back('linked');
