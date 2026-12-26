import { Baloo2_600SemiBold, Baloo2_700Bold, Baloo2_800ExtraBold } from '@expo-google-fonts/baloo-2';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  useFonts,
} from '@expo-google-fonts/inter';
import {
  JetBrainsMono_400Regular,
  JetBrainsMono_500Medium,
} from '@expo-google-fonts/jetbrains-mono';
import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Appearance, Platform, StyleSheet, View } from 'react-native';

import { queryClient } from '@/api/query-client';
import { initSentry, withSentry } from '@/config/sentry';
import { UpdateRequired } from '@/features/app-update/update-required';
import { BadgeUnlocks } from '@/features/achievements/badge-unlocks';
import { useAuthStore } from '@/features/auth/auth-store';
import { watchSessionEnd } from '@/features/auth/session-end';
import { useSettingsStore } from '@/features/settings/settings-store';
import { ThemeTransition, themeSnapshotTarget } from '@/features/settings/theme-transition';
import { systemSchemeOverride } from '@/theme/appearance';
import { palettes } from '@/theme/tokens';
import { useColors, useScheme } from '@/theme/use-colors';
// Defines the background location task. It must load at startup, because the
// OS can wake the app just to deliver GPS fixes, with no screen mounted.
import '@/tracking/location-task';

// Our colours, the status bar and the tab bar take the theme from Settings
// directly (see useScheme). iPhone is also told the theme, for the pieces it
// draws itself (see systemSchemeOverride). Android isn't: telling it makes it
// switch night mode and the whole app redraw a second time, which made theme
// changes slow. There, system pieces such as alerts follow the phone.

// Crash reports, as early as possible (does nothing until a Sentry DSN is set).
initSentry();

// Before any screen shows, so it hears of a session's end before they do.
watchSessionEnd();

SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true, duration: 300 });

// Keep native headers and screen transitions in sync with the selected palette.
function navigationTheme(base: typeof DarkTheme, colors: typeof palettes.dark) {
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.accentHi,
      background: colors.bg,
      card: colors.sheet,
      text: colors.text,
      border: colors.line,
      notification: colors.err,
    },
  };
}

const navigationThemes = {
  dark: navigationTheme(DarkTheme, palettes.dark),
  light: navigationTheme(DefaultTheme, palettes.light),
};

function RootLayout() {
  const colorScheme = useScheme();
  const authStatus = useAuthStore((s) => s.status);
  const colors = useColors();
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
    Baloo2_600SemiBold,
    Baloo2_700Bold,
    Baloo2_800ExtraBold,
  });

  const settingsLoaded = useSettingsStore((s) => s.loaded);
  const appearance = useSettingsStore((s) => s.settings.appearance);

  useEffect(() => {
    useAuthStore.getState().hydrate();
    // Read here, not in the signed-in layout, so the sign-in screens get the
    // hiker's theme too (settings belong to the phone, not the account).
    useSettingsStore
      .getState()
      .load()
      .catch((error: unknown) => console.warn('Could not read the settings', error));
  }, []);

  // Waits for the saved theme, so a default is never pushed to the phone first.
  useEffect(() => {
    if (!settingsLoaded) return;
    const override = systemSchemeOverride(Platform.OS, appearance);
    if (override) Appearance.setColorScheme(override);
  }, [settingsLoaded, appearance]);

  // Keep the native splash screen up until we know who is signed in, the
  // theme is read and the fonts are ready. If fonts fail, carry on with the
  // system font.
  const ready =
    authStatus !== 'loading' && settingsLoaded && (fontsLoaded || !!fontError);

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready) return null;

  const signedIn = authStatus === 'signedIn';
  // A back button on the app's background, like History's and Profile's stacks.
  const peopleScreen = {
    headerShown: true,
    title: '',
    // Without it iOS names the button after the route behind, "(app)". These
    // screens open from several places, so it can't name one of them.
    headerBackTitle: 'Back',
    animation: 'default',
    headerStyle: { backgroundColor: colors.bg },
    headerTintColor: colors.accentHi,
    headerShadowVisible: false,
    contentStyle: { backgroundColor: colors.bg },
  } as const;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={navigationThemes[colorScheme]}>
        {/* Light clock and icons on the dark theme, dark ones on the light theme. */}
        <StatusBar style={colorScheme === 'light' ? 'dark' : 'light'} />
        {/*
          The whole app in one view, so the theme change animation can take a
          picture of it (without the animation's own overlay, which is outside).
          collapsable={false} keeps Android from flattening it away.
        */}
        <View ref={themeSnapshotTarget} collapsable={false} style={styles.app}>
          {/*
            Protected screens only exist while their guard is true. Opening one
            that doesn't exist (or signing in/out) redirects to the first screen
            that does: the app when signed in, sign-in when signed out.
          */}
          <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
            <Stack.Protected guard={signedIn}>
              <Stack.Screen name="(app)" />
              {/* Over the tabs (the design hides them here), sliding up like a sheet. */}
              <Stack.Screen name="new-post/[hikeId]" options={{ animation: 'slide_from_bottom' }} />
              {/* A hike played back on a 3D map, full screen. */}
              <Stack.Screen name="replay/[hikeId]" options={{ animation: 'slide_from_bottom' }} />
              {/*
                The mountains around the hiker, full screen. Without the
                iPhone's swipe back: here swiping moves the map.
              */}
              <Stack.Screen
                name="record-3d"
                options={{ animation: 'slide_from_bottom', gestureEnabled: false }}
              />
              {/*
                People: someone's profile, follow lists and search. Not in the
                design; they sit over the tabs so any tab can open them, with
                only a back button (each screen shows its own title).
              */}
              <Stack.Screen name="users/[id]/index" options={peopleScreen} />
              <Stack.Screen name="users/[id]/followers" options={peopleScreen} />
              <Stack.Screen name="users/[id]/following" options={peopleScreen} />
              <Stack.Screen name="search" options={peopleScreen} />
              {/* Also over the tabs, so the new-post screen can open it and keep the post. */}
              <Stack.Screen name="privacy-zones" options={peopleScreen} />
            </Stack.Protected>
            <Stack.Protected guard={!signedIn}>
              <Stack.Screen name="sign-in" />
              <Stack.Screen name="sign-up" />
              <Stack.Screen name="forgot-password" />
              <Stack.Screen name="reset-password" />
            </Stack.Protected>
          </Stack>
          {/* Badge unlock banner and pop-up, over every signed-in screen. */}
          {signedIn && <BadgeUnlocks />}
          {/* Over everything, signed in or not, once the API says this version is too old. */}
          <UpdateRequired />
        </View>
        {/* Last, so the theme change animation covers every screen. */}
        <ThemeTransition />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  app: {
    flex: 1,
  },
});

export default withSentry(RootLayout);
