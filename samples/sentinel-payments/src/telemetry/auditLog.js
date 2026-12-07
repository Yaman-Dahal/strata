const buffer = [];

export async function recordAuditEvent(eventType, metadata = {}) {
  const entry = {
    ts: new Date().toISOString(),
    eventType,
    metadata
  };
  buffer.push(entry);
  if (buffer.length > 500) {
    buffer.shift();
  }
  return entry;
}

export function getRecentAuditEvents() {
  return [...buffer];
}
