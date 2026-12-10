/** A tapped alert opens its screen — also when the tap is what started the app. */
let mockResponse: any = null;
let mockSegments: string[] = [];
const mockPush = jest.fn();

jest.mock('react', () => ({ useEffect: (f: () => void) => f() }));
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) }, useSegments: () => mockSegments }));
jest.mock('expo-notifications', () => ({ useLastNotificationResponse: () => mockResponse }));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));

import { routeForPush, useOpenTappedNotification } from '@/notifications/openTapped';

const tap = (identifier: string, type: string) => ({ notification: { request: { identifier, content: { data: { type } } } } });

describe('opening a tapped notification', () => {
  beforeEach(() => mockPush.mockClear());

  it('waits for the home screen, then opens once', () => {
    mockResponse = tap('a', 'ANNOUNCEMENT');
    mockSegments = ['(app)'];
    useOpenTappedNotification(true);
    expect(mockPush).not.toHaveBeenCalled();

    mockSegments = ['(app)', 'admin'];
    useOpenTappedNotification(true);
    useOpenTappedNotification(true);
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/(app)/resident/announcements');
  });

  it('does nothing while signed out', () => {
    mockResponse = tap('b', 'BILL_PUBLISHED');
    mockSegments = ['(app)', 'resident'];
    useOpenTappedNotification(false);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('sends other alerts to the notification list', () => {
    expect(routeForPush('BILL_PUBLISHED')).toBe('/(app)/notifications');
    expect(routeForPush(undefined)).toBe('/(app)/notifications');
    expect(routeForPush('VISITOR_ARRIVED')).toBe('/(app)/visitors');
  });
});
