<?php
// The deploy workflow writes this file to ~/www/g8est.geight.io/g8est-private/config.php (outside public_html)
// from the STEAM_API_KEY secret. To set it up by hand instead, copy this file there and fill in the key.
// Never commit the real file.
return [
    // The site's own address, no trailing slash. Steam sends visitors back here.
    'site_url' => 'https://g8est.geight.io',
    // Steam Web API key: https://steamcommunity.com/dev/apikey (domain: g8est.geight.io)
    'steam_api_key' => 'PUT-YOUR-KEY-HERE',
    // SQLite database with the linked accounts; the folder is created if missing.
    'db_path' => __DIR__ . '/data/g8est.sqlite',
];
