import { evaluateTransactionRisk } from './riskEngine.js';
import { recordAuditEvent } from '../telemetry/auditLog.js';

export async function scheduleSettlement(entry) {
  const check = await evaluateTransactionRisk({
    merchantId: entry.merchantId,
    amountCents: entry.amountCents
  });

  if (check.hold) {
    await recordAuditEvent('settlement.held', { entryId: entry.id });
    return { held: true };
  }

  return { held: false, batchId: `batch_${entry.id}` };
}
