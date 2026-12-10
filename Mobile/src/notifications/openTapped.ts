/**
 * Tapping a phone alert opens what it is about.
 *
 * The tap is read with useLastNotificationResponse, not with a listener: a tap that *starts* the app happens before any
 * listener exists, so a listener only worked while the app was already running. And the screen is opened only once the
 * person is signed in and has landed on their home screen, so the sign-in redirects cannot replace it.
 */
import { useEffect } from 'react';
import { router, useSegments } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useQueryClient } from '@tanstack/react-query';

export function routeForPush(type: unknown): string {
  switch (type) {
    // A visitor at the gate needs an answer now: go straight to the right screen for this person.
    case 'VISITOR_REQUEST':
    case 'VISITOR_ARRIVED':
    case 'VISITOR_OVERRIDE':
      return '/(app)/visitors';
    case 'VISITOR_DECISION':
      return '/(app)/guard';
    case 'HELPER_ARRIVED':
    case 'HELPER_SUSPENDED':
      return '/(app)/household-help';
    case 'PARKING_ALLOCATED':
    case 'PARKING_RELEASED':
    case 'VEHICLE_REMOVED':
      return '/(app)/vehicles';
    case 'UTILITY_REMINDER':
      return '/(app)/electricity';
    case 'PARCEL_RECEIVED':
      return '/(app)/deliveries';
    // The alert carries only the first lines of an announcement; the whole text is on its own screen.
    case 'ANNOUNCEMENT':
      return '/(app)/resident/announcements';
    default:
      return '/(app)/notifications';
  }
}

// Kept outside the hook so signing out and in again does not reopen an alert that was already opened.
let openedId: string | null = null;

export function useOpenTappedNotification(signedIn: boolean): void {
  const response = Notifications.useLastNotificationResponse();
  const segments = useSegments() as string[];
  const queryClient = useQueryClient();
  const landed = signedIn && segments[0] === '(app)' && segments.length > 1;

  useEffect(() => {
    if (!landed || !response) return;
    const { identifier, content } = response.notification.request;
    if (openedId === identifier) return;
    openedId = identifier;
    void queryClient.invalidateQueries(); // opened from a push: show what it is about, not what was loaded before
    router.push(routeForPush((content.data as { type?: unknown } | undefined)?.type) as any);
  }, [landed, response, queryClient]);
}
