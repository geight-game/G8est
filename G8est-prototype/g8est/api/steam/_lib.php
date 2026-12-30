<?php
// Shared code for the Steam account link. Not an endpoint: every endpoint defines G8EST first.
if (!defined('G8EST')) { http_response_code(404); exit; }

const STEAM_OPENID = 'https://steamcommunity.com/openid/login';
const STEAM_API = 'https://api.steampowered.com';
const STEAM_ID_RE = '#^https://steamcommunity\.com/openid/id/(7656119\d{10})/?$#';

// Settings live outside public_html, e.g. ~/www/g8est.geight.io/g8est-private/config.php.
// G8EST_CONFIG points somewhere else (used by the local tests).
function config(): array {
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    $path = getenv('G8EST_CONFIG') ?: dirname(__DIR__, 3) . '/g8est-private/config.php';
    if (!is_file($path)) fail(503, 'not_configured', 'Steam 連結尚未設定（找不到 config.php）');
    $cfg = require $path;
    foreach (['site_url', 'steam_api_key', 'db_path'] as $k) {
        if (empty($cfg[$k])) fail(503, 'not_configured', "config.php 缺少 $k");
    }
    $cfg['site_url'] = rtrim($cfg['site_url'], '/');
    $cfg += ['openid_url' => STEAM_OPENID, 'api_base' => STEAM_API];
    return $cfg;
}

function start_session(): void {
    $secure = str_starts_with(config()['site_url'], 'https://');
    session_name('g8est_sid');
    // Lax: the browser still sends the cookie when Steam sends the visitor back with a top-level GET.
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Lax']);
    session_start();
}

function json_out(array $data, int $code = 200): never {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(int $code, string $error, string $message): never {
    json_out(['error' => $error, 'message' => $message], $code);
}

// State-changing endpoints: POST only, and only from our own pages.
function require_post_same_origin(): void {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail(405, 'method', '請用 POST');
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && rtrim($origin, '/') !== config()['site_url']) fail(403, 'origin', '來源不符');
    if (($_SERVER['HTTP_X_G8EST'] ?? '') !== '1') fail(403, 'header', '缺少 X-G8est 標頭');
}

function db(): PDO {
    static $pdo = null;
    if ($pdo) return $pdo;
    $path = config()['db_path'];
    if (!is_dir(dirname($path))) mkdir(dirname($path), 0700, true);
    $pdo = new PDO('sqlite:' . $path, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $pdo->exec('PRAGMA journal_mode = WAL');
    $pdo->exec('CREATE TABLE IF NOT EXISTS steam_accounts (
        steamid           TEXT PRIMARY KEY,   -- SteamID64
        persona_name      TEXT,
        avatar_url        TEXT,
        profile_url       TEXT,
        profile_public    INTEGER,            -- 1 when communityvisibilitystate = 3
        wishlist_consent  INTEGER NOT NULL DEFAULT 0,
        wishlist_json     TEXT,               -- [{"appid":..,"priority":..,"date_added":..}], only with consent
        wishlist_status   TEXT,               -- ok | private | error | NULL
        wishlist_fetched_at TEXT,
        linked_at         TEXT NOT NULL,
        last_login_at     TEXT NOT NULL
    )');
    return $pdo;
}

function now(): string { return gmdate('Y-m-d\TH:i:s\Z'); }

function http(string $url, ?array $post = null): array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 15,
        CURLOPT_USERAGENT => 'G8est/1.0',
    ]);
    if ($post !== null) {
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query($post));
    }
    $body = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    return [$code, $body === false ? '' : $body];
}

function fetch_profile(string $steamid): ?array {
    $c = config();
    [$code, $body] = http($c['api_base'] . '/ISteamUser/GetPlayerSummaries/v2/?' .
        http_build_query(['key' => $c['steam_api_key'], 'steamids' => $steamid]));
    $p = $code === 200 ? (json_decode($body, true)['response']['players'][0] ?? null) : null;
    if (!$p) return null;
    return [
        'persona_name' => (string) ($p['personaname'] ?? ''),
        'avatar_url' => (string) ($p['avatarfull'] ?? $p['avatarmedium'] ?? ''),
        'profile_url' => (string) ($p['profileurl'] ?? ''),
        'profile_public' => (int) (($p['communityvisibilitystate'] ?? 0) == 3),
    ];
}

// Reads the wishlist and stores it. Steam only returns it when the wishlist is public.
function refresh_wishlist(string $steamid): void {
    $c = config();
    [$code, $body] = http($c['api_base'] . '/IWishlistService/GetWishlist/v1/?' .
        http_build_query(['key' => $c['steam_api_key'], 'steamid' => $steamid]));
    $resp = $code === 200 ? (json_decode($body, true)['response'] ?? null) : null;
    if (is_array($resp) && isset($resp['items'])) {
        $items = array_map(fn($i) => [
            'appid' => (int) $i['appid'],
            'priority' => (int) ($i['priority'] ?? 0),
            'date_added' => (int) ($i['date_added'] ?? 0),
        ], $resp['items']);
        [$json, $status] = [json_encode($items), 'ok'];
    } elseif (is_array($resp) || $code === 401 || $code === 403) {
        [$json, $status] = [null, 'private']; // empty response: private, or nothing on the list
    } else {
        [$json, $status] = [null, 'error'];
    }
    db()->prepare('UPDATE steam_accounts SET wishlist_json = ?, wishlist_status = ?, wishlist_fetched_at = ? WHERE steamid = ?')
        ->execute([$json, $status, now(), $steamid]);
}

function account(string $steamid): ?array {
    $st = db()->prepare('SELECT * FROM steam_accounts WHERE steamid = ?');
    $st->execute([$steamid]);
    return $st->fetch(PDO::FETCH_ASSOC) ?: null;
}

// What the page gets back: no API key, no raw session data.
function public_account(array $a): array {
    $wl = $a['wishlist_json'] ? json_decode($a['wishlist_json'], true) : [];
    return [
        'linked' => true,
        'steamid' => $a['steamid'],
        'name' => $a['persona_name'],
        'avatar' => $a['avatar_url'],
        'profileUrl' => $a['profile_url'],
        'profilePublic' => (bool) $a['profile_public'],
        'linkedAt' => $a['linked_at'],
        'wishlist' => [
            'consent' => (bool) $a['wishlist_consent'],
            'status' => $a['wishlist_status'],
            'count' => count($wl),
            'appids' => array_column($wl, 'appid'),
            'fetchedAt' => $a['wishlist_fetched_at'],
        ],
    ];
}
