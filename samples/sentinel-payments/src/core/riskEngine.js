// Intentional cycle: riskEngine -> ledger -> settlement -> riskEngine
import { postLedgerEntry } from './ledger.js';
import { recordAuditEvent } from '../telemetry/auditLog.js';

export async function evaluateTransactionRisk(payload) {
  let score = 0;
  if (payload.amountCents > 500000) score += 45;
  if (payload.country && payload.country !== 'US') score += 20;
  if (payload.velocityCount > 10) score += 35;

  if (score >= 80) {
    await recordAuditEvent('risk.high_score', { score });
    return { blocked: true, hold: true, reason: 'Risk threshold exceeded' };
  }

  if (payload.reconcileReserve) {
    await postLedgerEntry({ merchantId: payload.merchantId, amountCents: 0, currency: 'USD' });
  }

  return { blocked: false, hold: score >= 50, score };
}
