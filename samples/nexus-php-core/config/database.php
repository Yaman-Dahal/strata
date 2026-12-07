<?php
function getDbConnection(): PDO {
    $dsn = getenv('NEXUS_DB_DSN') ?: 'mysql:host=127.0.0.1;dbname=nexus_core';
    $user = getenv('NEXUS_DB_USER') ?: 'root';
    $pass = getenv('NEXUS_DB_PASS') ?: '';
    return new PDO($dsn, $user, $pass, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
}
