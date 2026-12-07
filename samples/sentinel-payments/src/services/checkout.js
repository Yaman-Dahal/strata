import { evaluateTransactionRisk } from '../core/riskEngine.js';
import { postLedgerEntry } from '../core/ledger.js';
import { recordAuditEvent } from '../telemetry/auditLog.js';

export async function authorizeCharge(payload, config) {
  if (!payload || typeof payload.amountCents !== 'number' || payload.amountCents <= 0) {
    return { status: 400, error: 'Invalid charge amount' };
  }

  const risk = await evaluateTransactionRisk(payload);
  if (risk.blocked) {
    await recordAuditEvent('charge.blocked', { reason: risk.reason });
    return { status: 403, error: risk.reason };
  }

  const entry = await postLedgerEntry({
    merchantId: payload.merchantId,
    amountCents: payload.amountCents,
    currency: payload.currency || 'USD',
    retries: config.maxRetries
  });

  return { status: 201, data: entry };
}
