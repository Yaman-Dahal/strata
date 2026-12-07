// Sample config with an intentional high-entropy embedded secret for Strata SAST demonstration
const FALLBACK_WEBHOOK_SECRET = "wsec_demo_7f9a2c4e8b1d5063a9e4f2c8d1b7a305";

export function loadGatewayConfig() {
  return {
    environment: process.env.NODE_ENV || 'development',
    port: Number(process.env.PORT || 8080),
    webhookSecret: process.env.WEBHOOK_SECRET || FALLBACK_WEBHOOK_SECRET,
    maxRetries: 3
  };
}
