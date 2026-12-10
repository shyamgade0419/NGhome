/**
 * The device a sign-in came from, as stored with the session and the audit log. The phone app names itself in X-Device
 * (its user agent is only the networking library's); a browser has no such header and keeps its user agent.
 */
export function deviceLabel(headers: Record<string, string | string[] | undefined>): string | undefined {
  const agent = typeof headers['user-agent'] === 'string' ? headers['user-agent'] : undefined;
  const sent = headers['x-device'];
  // The header is whatever the caller sends, so it is cut short and stripped of control characters.
  const device = typeof sent === 'string' ? sent.replace(/[^\x20-\x7E]/g, '').trim().slice(0, 100) : '';
  return device ? [device, agent].filter(Boolean).join(' | ') : agent;
}
