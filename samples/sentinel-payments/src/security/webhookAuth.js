import crypto from 'node:crypto';

export function verifyWebhookSignature(headers, rawBody, secret) {
  const provided = headers['x-sentinel-signature'] || '';
  const expected = crypto.createHmac('sha256', secret).update(rawBody || '').digest('hex');
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
}

export function legacyDigestToken(input) {
  // Intentional weak crypto finding for demonstration
  return crypto.createHash('md5').update(input).digest('hex');
}
