<?php
// POST: sign out in this browser. ?forget=1 also deletes everything stored about the account (unlink).
define('G8EST', 1);
require __DIR__ . '/_lib.php';

config();
require_post_same_origin();
start_session();
$id = $_SESSION['steamid'] ?? null;
if ($id && ($_GET['forget'] ?? '') === '1') {
    db()->prepare('DELETE FROM steam_accounts WHERE steamid = ?')->execute([$id]);
}
$_SESSION = [];
session_destroy();
json_out(['linked' => false]);
