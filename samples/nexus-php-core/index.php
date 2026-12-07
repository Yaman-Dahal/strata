<?php
require_once 'config/database.php';
require_once 'auth/session.php';
require_once 'controllers/invoiceController.php';

$requestPath = $_GET['route'] ?? 'invoices';
if (!validateActiveSession($_COOKIE['nexus_sid'] ?? '')) {
    http_response_code(401);
    echo json_encode(['error' => 'Unauthorized']);
    exit;
}

echo handleInvoiceRoute($requestPath, $_GET);
