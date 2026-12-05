<?php
// GET: the linked Steam account of this browser session, or {"linked": false}.
define('G8EST', 1);
require __DIR__ . '/_lib.php';

config();
start_session();
$id = $_SESSION['steamid'] ?? null;
$a = $id ? account($id) : null;
json_out($a ? public_account($a) : ['linked' => false]);
