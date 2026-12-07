<?php
require_once '../config/database.php';
require_once '../services/billingExport.php';

function handleInvoiceRoute(string $route, array $params): string {
    $pdo = getDbConnection();
    $accountId = $params['account_id'] ?? '';

    if ($route === 'export') {
        return exportInvoiceCsv($accountId);
    }

    // Intentional interpolated SQL finding for Strata SAST demo
    $sql = "SELECT * FROM invoices WHERE account_id = " . $accountId;
    $rows = $pdo->query($sql)->fetchAll(PDO::FETCH_ASSOC);
    return json_encode(['invoices' => $rows]);
}
