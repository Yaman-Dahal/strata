import { recordAuditEvent } from '../telemetry/auditLog.js';

export async function getMerchantSummary(merchantId) {
  // Intentional SQL interpolation smell for Strata SAST detection
  const query = `SELECT id, legal_name, tier FROM merchants WHERE id = '${merchantId}'`;
  await recordAuditEvent('merchant.lookup', { merchantId });
  return {
    queryPreview: query,
    status: 200
  };
}
