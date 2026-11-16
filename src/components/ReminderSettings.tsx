import React, {useCallback, useEffect, useState} from 'react';
import {AppState, Linking, View} from 'react-native';
import {Button, Text, useTheme} from 'react-native-paper';
import notifee from '@notifee/react-native';
import {exactAlarmsAllowed, permissionState, requestPermission, sendTest, syncReminders, type PermissionState} from '../reminders/scheduler';

/** Profile section: are reminders allowed on this phone, and a button to prove they work. */
export function ReminderSettings() {
  const theme = useTheme();
  const [perm, setPerm] = useState<PermissionState>('unknown');
  const [exact, setExact] = useState(true);
  const [msg, setMsg] = useState('');

  const refresh = useCallback(async () => {
    setPerm(await permissionState());
    setExact(await exactAlarmsAllowed());
  }, []);
  useEffect(() => {
    void refresh();
    const sub = AppState.addEventListener('change', s => s === 'active' && void refresh()); // back from system settings
    return () => sub.remove();
  }, [refresh]);

  const enable = async () => {
    const s = await requestPermission();
    setPerm(s);
    if (s === 'granted') void syncReminders().catch(() => {});
    else setMsg('Notifications are blocked. Open the phone settings to allow them.');
  };

  return (
    <View style={{marginTop: 24}}>
      <Text variant="titleMedium">Reminders</Text>
      <Text variant="bodySmall" style={{marginTop: 4, color: theme.colors.onSurfaceVariant}} testID="reminder-status">
        {perm === 'granted' ? 'Notifications are allowed. Tasks with a reminder will notify you, even when the app is closed.' : 'Notifications are not allowed yet, so reminders cannot appear.'}
      </Text>
      {!exact && perm === 'granted' && (
        <Text variant="bodySmall" style={{marginTop: 4, color: theme.colors.error}}>
          Exact alarms are off, so reminders may be a few minutes late.
        </Text>
      )}
      <View style={{flexDirection: 'row', flexWrap: 'wrap', marginTop: 8}}>
        {perm !== 'granted' && (
          <Button mode="contained-tonal" onPress={enable} style={{marginRight: 8, marginBottom: 8}} testID="reminder-enable">
            Allow notifications
          </Button>
        )}
        {perm === 'denied' && (
          <Button mode="outlined" onPress={() => notifee.openNotificationSettings().catch(() => Linking.openSettings())} style={{marginRight: 8, marginBottom: 8}} testID="reminder-open-settings">
            Open phone settings
          </Button>
        )}
        <Button
          mode="outlined"
          disabled={perm !== 'granted'}
          onPress={() => {
            void sendTest(5).then(() => setMsg('A test notification will appear in 5 seconds. You can close the app to try it.'));
          }}
          style={{marginBottom: 8}}
          testID="reminder-test">
          Send test notification
        </Button>
      </View>
      {!!msg && (
        <Text variant="bodySmall" testID="reminder-msg">
          {msg}
        </Text>
      )}
    </View>
  );
}
