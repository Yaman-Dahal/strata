import { loadGatewayConfig } from './config/env.js';
import { createRouter } from './api/router.js';
import { verifyWebhookSignature } from './security/webhookAuth.js';
import { recordAuditEvent } from './telemetry/auditLog.js';

export async function bootstrapGateway(request) {
  const config = loadGatewayConfig();
  const router = createRouter(config);

  if (request.path.startsWith('/webhooks')) {
    const valid = verifyWebhookSignature(request.headers, request.body, config.webhookSecret);
    if (!valid) {
      await recordAuditEvent('webhook.rejected', { ip: request.ip });
      return { status: 401, error: 'Invalid signature' };
    }
  }

  return router.dispatch(request);
}
