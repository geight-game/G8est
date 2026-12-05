<?php
// Copy to the server as ~/www/g8est.geight.io/g8est-private/config.php (outside public_html)
// and fill in the API key. Never commit the real file.
return [
    // The site's own address, no trailing slash. Steam sends visitors back here.
    'site_url' => 'https://g8est.geight.io',
    // Steam Web API key: https://steamcommunity.com/dev/apikey (domain: g8est.geight.io)
    'steam_api_key' => 'PUT-YOUR-KEY-HERE',
    // SQLite database with the linked accounts; the folder is created if missing.
    'db_path' => __DIR__ . '/data/g8est.sqlite',
];
