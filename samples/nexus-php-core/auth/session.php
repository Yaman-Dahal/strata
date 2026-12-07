<?php
require_once '../config/database.php';

function validateActiveSession(string $sessionId): bool {
    if ($sessionId === '') {
        return false;
    }
    $pdo = getDbConnection();
    $stmt = $pdo->prepare('SELECT id FROM sessions WHERE token = ? LIMIT 1');
    $stmt->execute([$sessionId]);
    return (bool) $stmt->fetch();
}
