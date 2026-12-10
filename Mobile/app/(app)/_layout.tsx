import React from 'react';
import { Stack, Redirect } from 'expo-router';
import { useAuthContext } from '@/auth/AuthContext';
import { LoadingState } from '@/components/ui/LoadingState';
import { useOpenTappedNotification } from '@/notifications/openTapped';

export default function AppLayout() {
  const { isAuthenticated, isLoading, needsSocietySelection } = useAuthContext();
  useOpenTappedNotification(!isLoading && isAuthenticated);

  if (isLoading) return <LoadingState fullscreen message="Loading your society..." />;

  if (!isAuthenticated) {
    if (needsSocietySelection) return <Redirect href="/(society-select)" />;
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <Stack screenOptions={{ headerShown: false, animation: 'none' }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="admin" />
      <Stack.Screen name="resident" />
      <Stack.Screen name="help" />
      <Stack.Screen name="maintenance-sheet" />
      <Stack.Screen name="monthly-report" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="documents" />
      <Stack.Screen name="my-bills" />
      <Stack.Screen name="directory" />
      <Stack.Screen name="forum" />
      <Stack.Screen name="chat" />
      <Stack.Screen name="amenities" />
      <Stack.Screen name="visitors" />
      <Stack.Screen name="deliveries" />
      <Stack.Screen name="household-help" />
      <Stack.Screen name="vehicles" />
      <Stack.Screen name="electricity" />
      <Stack.Screen name="guard" />
    </Stack>
  );
}
