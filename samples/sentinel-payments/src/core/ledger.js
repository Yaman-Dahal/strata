import { scheduleSettlement } from './settlement.js';
import { recordAuditEvent } from '../telemetry/auditLog.js';

export async function postLedgerEntry(tx) {
  if (!tx.merchantId) {
    throw new Error('merchantId is required');
  }

  const entry = {
    id: `led_${Date.now()}`,
    merchantId: tx.merchantId,
    amountCents: tx.amountCents,
    currency: tx.currency
  };

  await recordAuditEvent('ledger.posted', entry);
  await scheduleSettlement(entry);
  return entry;
}
