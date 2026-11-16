import React, {useEffect} from 'react';
import {StatusBar, useColorScheme} from 'react-native';
import {PaperProvider} from 'react-native-paper';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {NavigationContainer, DarkTheme as NavDark, DefaultTheme as NavLight} from '@react-navigation/native';
import {RootNavigator} from './src/navigation/RootNavigator';
import {useAuthStore} from './src/store/authStore';
import {useSettingsStore} from './src/store/settingsStore';
import {useNotesStore} from './src/store/notesStore';
import {syncRuntime} from './src/sync/runtime';
import {useSyncStore} from './src/store/syncStore';
import {trashService} from './src/services/trash/trashService';
import {darkTheme, lightTheme} from './src/theme';

export default function App() {
  const system = useColorScheme();
  const mode = useSettingsStore(s => s.themeMode);
  const dark = mode === 'system' ? system === 'dark' : mode === 'dark';
  const theme = dark ? darkTheme : lightTheme;

  useEffect(() => {
    useSettingsStore.getState().hydrate();
    return useAuthStore.getState().start();
  }, []);

  const uid = useAuthStore(s => s.user?.uid ?? null);

  // Open this user's local database (each account has its own file) and start syncing; close it on sign-out.
  useEffect(() => {
    if (uid) void syncRuntime.start(uid).catch(e => useSyncStore.getState().set({state: 'error', lastError: String(e?.message ?? e)}));
    else void syncRuntime.stop();
  }, [uid]);

  // Automatic trash cleanup (no server on the free plan): when a user is signed in, remove trashed items older than the
  // retention period - at most once every 12 hours, silently, and never blocking the UI.
  const hydrated = useSettingsStore(s => s.hydrated);
  const ready = useSyncStore(s => s.ready);
  const retention = useSettingsStore(s => s.trashRetentionDays);
  useEffect(() => {
    if (!uid || !hydrated || !ready) return;
    const t = setTimeout(() => void trashService.purgeIfDue(retention), 5000); // let the first screen load first
    return () => clearTimeout(t);
  }, [uid, hydrated, retention, ready]);

  // Never show one user's cached lists to the next user who signs in on this device.
  useEffect(() => {
    useNotesStore.getState().reset();
  }, [uid]);

  const navTheme = {
    ...(dark ? NavDark : NavLight),
    colors: {
      ...(dark ? NavDark : NavLight).colors,
      background: theme.colors.background,
      card: theme.colors.surface,
      primary: theme.colors.primary,
      text: theme.colors.onSurface,
    },
  };

  return (
    <SafeAreaProvider>
      <PaperProvider theme={theme}>
        <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
        <NavigationContainer theme={navTheme}>
          <RootNavigator />
        </NavigationContainer>
      </PaperProvider>
    </SafeAreaProvider>
  );
}
