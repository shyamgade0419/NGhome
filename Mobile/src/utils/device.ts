/**
 * What this phone is, sent with every request so a sign-in can be traced to a kind of phone ("samsung SM-A525F
 * (Android 14)"). Without it the server only sees the networking library, which is the same on every Android phone.
 * Apple does not give the iPhone's model to React Native, so an iPhone says only that and its iOS version.
 */
import { Platform } from 'react-native';

export const DEVICE_HEADER = 'X-Device';

export function describeDevice(os: string, constants: Record<string, unknown>): string {
  const text = (key: string) => (typeof constants[key] === 'string' ? (constants[key] as string).trim() : '');
  const name =
    os === 'android'
      ? `${[text('Manufacturer'), text('Model')].filter(Boolean).join(' ')} (Android ${text('Release')})`
      : `${text('interfaceIdiom') === 'pad' ? 'iPad' : 'iPhone'} (iOS ${text('osVersion')})`;
  // A header may only hold plain characters; a phone maker's name in another script would stop the request.
  return name.replace(/[^\x20-\x7E]/g, '').trim().slice(0, 100);
}

export function deviceHeaders(): Record<string, string> {
  const constants = (Platform?.constants ?? {}) as unknown as Record<string, unknown>;
  return Platform?.OS ? { [DEVICE_HEADER]: describeDevice(Platform.OS, constants) } : {};
}
