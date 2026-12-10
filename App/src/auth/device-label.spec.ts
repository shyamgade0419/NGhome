import { deviceLabel } from './device-label';

describe('deviceLabel', () => {
  it('puts the phone before the user agent', () => {
    expect(deviceLabel({ 'x-device': 'samsung SM-A525F (Android 14)', 'user-agent': 'okhttp/4.12.0' })).toBe('samsung SM-A525F (Android 14) | okhttp/4.12.0');
  });

  it('keeps the user agent for a browser or an older app', () => {
    expect(deviceLabel({ 'user-agent': 'node' })).toBe('node');
    expect(deviceLabel({})).toBeUndefined();
  });

  it('cuts a long or unprintable header down', () => {
    expect(deviceLabel({ 'x-device': `a\n${'b'.repeat(300)}` })).toHaveLength(100);
  });
});
