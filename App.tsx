import React, {useEffect} from 'react';
import {AppState, StatusBar, useColorScheme} from 'react-native';
import {PaperProvider} from 'react-native-paper';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {NavigationContainer, DarkTheme as NavDark, DefaultTheme as NavLight} from '@react-navigation/native';
import {RootNavigator} from './src/navigation/RootNavigator';
import {useAuthStore} from './src/store/authStore';
import {useSettingsStore} from './src/store/settingsStore';
import {useNotesStore} from './src/store/notesStore';
import notifee from '@notifee/react-native';
import {navigationRef, openEvent, openTask} from './src/navigation/navigationRef';
import {handleReminderEvent} from './src/reminders/events';
import {clearAllReminders, startReminderScheduling, stopReminderScheduling} from './src/reminders/scheduler';
import {syncRuntime} from './src/sync/runtime';
import {useSyncStore} from './src/store/syncStore';
import {trashService} from './src/services/trash/trashService';
import {darkTheme, lightTheme} from './src/theme';
import {useAppLockStore} from './src/store/appLockStore';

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
  const ready = useSyncStore(s => s.ready);

  // Open this user's local database (each account has its own file) and start syncing; close it on sign-out.
  useEffect(() => {
    if (uid) void syncRuntime.start(uid).catch(e => useSyncStore.getState().set({state: 'error', lastError: String(e?.message ?? e)}));
    else void syncRuntime.stop();
  }, [uid]);

  // Reminders: keep Android alarms in step with the tasks in the local database; remove them all on sign-out.
  useEffect(() => {
    if (uid && ready) {
      startReminderScheduling();
      return stopReminderScheduling;
    }
    if (!uid) void clearAllReminders();
  }, [uid, ready]);

  // Tapping a reminder opens the task or event: while the app runs (foreground event) and when the tap started the app (initial notification).
  useEffect(() => {
    if (!uid || !ready) return;
    const off = notifee.onForegroundEvent(e => void handleReminderEvent(e, openTask, openEvent));
    const t = setTimeout(() => {
      notifee
        .getInitialNotification()
        .then(n => {
          if (n?.pressAction.id !== 'default') return;
          const taskId = n?.notification.data?.taskId;
          const eventId = n?.notification.data?.eventId;
          if (typeof eventId === 'string') openEvent(eventId);
          else if (typeof taskId === 'string') openTask(taskId);
        })
        .catch(() => {});
    }, 600);
    return () => {
      off();
      clearTimeout(t);
    };
  }, [uid, ready]);

  // Automatic trash cleanup (no server on the free plan): when a user is signed in, remove trashed items older than the
  // retention period - at most once every 12 hours, silently, and never blocking the UI.
  const hydrated = useSettingsStore(s => s.hydrated);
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

  // App lock: leaving the app (background/inactive) re-locks immediately when the PIN lock is on. No grace period in v1.
  const appLockEnabled = useSettingsStore(s => s.appLockEnabled);
  useEffect(() => {
    if (!appLockEnabled) return;
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background' || state === 'inactive') useAppLockStore.getState().setLocked(true);
    });
    return () => sub.remove();
  }, [appLockEnabled]);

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
        <NavigationContainer theme={navTheme} ref={navigationRef}>
          <RootNavigator />
        </NavigationContainer>
      </PaperProvider>
    </SafeAreaProvider>
  );
}
