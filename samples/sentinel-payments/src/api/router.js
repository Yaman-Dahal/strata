import { authorizeCharge } from '../services/checkout.js';
import { getMerchantSummary } from '../services/merchantRepo.js';
import { recordAuditEvent } from '../telemetry/auditLog.js';

export function createRouter(config) {
  async function dispatch(req) {
    if (req.method === 'POST' && req.path === '/v1/charges') {
      return authorizeCharge(req.body, config);
    }
    if (req.method === 'GET' && req.path === '/v1/merchants') {
      return getMerchantSummary(req.query.merchantId);
    }
    await recordAuditEvent('route.not_found', { path: req.path });
    return { status: 404, error: 'Route not found' };
  }

  return { dispatch };
}
