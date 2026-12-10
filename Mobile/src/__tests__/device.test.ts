jest.mock('react-native', () => ({ Platform: { OS: 'android', constants: { Manufacturer: 'samsung', Model: 'SM-A525F', Release: '14' } } }));

import { describeDevice, deviceHeaders } from '@/utils/device';

describe('what the phone says it is', () => {
  it('names the Android maker, model and version', () => {
    expect(deviceHeaders()).toEqual({ 'X-Device': 'samsung SM-A525F (Android 14)' });
  });

  it('says iPhone or iPad with the iOS version', () => {
    expect(describeDevice('ios', { interfaceIdiom: 'phone', osVersion: '27.2' })).toBe('iPhone (iOS 27.2)');
    expect(describeDevice('ios', { interfaceIdiom: 'pad', osVersion: '27.2' })).toBe('iPad (iOS 27.2)');
  });

  it('drops characters a header cannot carry', () => {
    expect(describeDevice('android', { Manufacturer: 'तेज', Model: 'X1', Release: '14' })).toBe('X1 (Android 14)');
  });
});
