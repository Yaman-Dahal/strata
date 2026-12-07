<?php
require_once '../config/database.php';

function exportInvoiceCsv(string $accountId): string {
    $safeId = preg_replace('/[^A-Za-z0-9_-]/', '', $accountId);
    $pdo = getDbConnection();
    $stmt = $pdo->prepare('SELECT id, total_cents, issued_at FROM invoices WHERE account_id = ?');
    $stmt->execute([$safeId]);
    return json_encode($stmt->fetchAll(PDO::FETCH_ASSOC));
}
