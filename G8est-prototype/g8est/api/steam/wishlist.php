<?php
// POST consent=1: allow reading the wishlist and read it now. consent=0: withdraw and delete the stored copy.
define('G8EST', 1);
require __DIR__ . '/_lib.php';

config();
require_post_same_origin();
start_session();
$id = $_SESSION['steamid'] ?? null;
if (!$id || !account($id)) fail(401, 'not_linked', '請先連結 Steam');

$consent = ($_POST['consent'] ?? '') === '1';
db()->prepare('UPDATE steam_accounts SET wishlist_consent = ? WHERE steamid = ?')->execute([(int) $consent, $id]);
if ($consent) {
    refresh_wishlist($id);
} else {
    db()->prepare('UPDATE steam_accounts SET wishlist_json = NULL, wishlist_status = NULL, wishlist_fetched_at = NULL WHERE steamid = ?')->execute([$id]);
}
json_out(public_account(account($id)));
