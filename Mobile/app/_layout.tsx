import React, { useEffect } from 'react';
import { router, Stack, usePathname } from 'expo-router';
import { POLL_EVERY_MS, STALE_AFTER_MS, startLiveRefresh } from '@/query/liveRefresh';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans';
import { AuthProvider } from '@/auth/AuthContext';
import { BackHandler, Platform, StyleSheet } from 'react-native';

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: STALE_AFTER_MS,
      gcTime: 5 * 60_000,
      // What is on screen is re-read every half minute while the app is open (not in the background — React
      // Query pauses it once the app is no longer in focus), and again the moment the app comes back to the front.
      refetchInterval: POLL_EVERY_MS,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
    },
    mutations: {
      retry: 0,
    },
  },
});

export default function RootLayout() {
  // The heading font is bundled with the app; the splash screen stays up for the instant it takes to register it, so no
  // screen ever draws first in the system font. If it cannot load, the app carries on in the system font.
  const [fontsLoaded, fontError] = useFonts({ PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold });
  useEffect(() => {
    if (fontsLoaded || fontError) SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  // Refetch when the app returns to the front, when the network is back, and when a push arrives.
  useEffect(() => startLiveRefresh(queryClient), []);

  // Opening another screen: the tabs stay mounted behind it, so a tab last read minutes ago would otherwise be
  // shown as it was. Anything past its freshness window is re-read as soon as the person lands on it.
  const pathname = usePathname();
  useEffect(() => {
    void queryClient.refetchQueries({ type: 'active', stale: true });
  }, [pathname]);

  // Android's hardware back button is a well-documented gap in this exact
  // stack (expo-router + Tabs holding hidden detail screens like
  // admin/payments/[id] as plain Tabs.Screen siblings rather than a nested
  // Stack): the on-screen back arrow works because ScreenHeader calls
  // router.back() directly, but the hardware key bypasses expo-router's own
  // history and falls through to React Navigation/Android's default —
  // which, once it can't find anything to pop at that level, closes the
  // whole app instead of going up a screen. Feeding hardware back into the
  // same router.back() call as the on-screen arrow fixes it without needing
  // to restructure every tab into its own nested Stack.
  // https://github.com/expo/expo/issues/33489
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canGoBack()) {
        router.back();
        return true;
      }
      return false; // nothing left to go back to — let Android exit the app as normal
    });
    return () => sub.remove();
  }, []);

  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <StatusBar style="dark" />
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="index" />
              <Stack.Screen name="welcome" />
              <Stack.Screen name="(auth)" />
              <Stack.Screen name="(society-select)" />
              <Stack.Screen name="(app)" />
            </Stack>
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
