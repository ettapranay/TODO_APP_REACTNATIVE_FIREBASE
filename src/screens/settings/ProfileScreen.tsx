import React, {useState} from 'react';
import {View} from 'react-native';
import {Button, Divider, HelperText, List, SegmentedButtons, Snackbar, Switch, Text, useTheme} from 'react-native-paper';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {runFirestoreSelfTest, type StepResult} from '../../dev/firestoreSelfTest';
import {FormTextField} from '../../components/FormTextField';
import {ScreenContainer} from '../../components/ScreenContainer';
import {authService} from '../../services/auth/authService';
import {useAuthStore} from '../../store/authStore';
import {useSettingsStore, type ThemeMode} from '../../store/settingsStore';
import {friendlyError} from '../../utils/firebaseErrors';
import {profileSchema, type ProfileForm} from '../../utils/validation';

export function ProfileScreen() {
  const theme = useTheme();
  const user = useAuthStore(s => s.user);
  const displayName = useAuthStore(s => s.displayName);
  const setDisplayName = useAuthStore(s => s.setDisplayName);
  const {themeMode, setThemeMode} = useSettingsStore();
  const moveCompleted = useSettingsStore(s => s.moveCompletedChecklistItems);
  const setMoveCompleted = useSettingsStore(s => s.setMoveCompletedChecklistItems);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const {control, handleSubmit, formState: {isSubmitting, isDirty}} = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    values: {displayName},
  });

  const [steps, setSteps] = useState<StepResult[]>([]);
  const [testing, setTesting] = useState(false);
  const runSelfTest = async () => {
    setSteps([]);
    setTesting(true);
    await runFirestoreSelfTest(r => setSteps(s => [...s, r]));
    setTesting(false);
  };

  const save = handleSubmit(async v => {
    if (!user) return;
    setError('');
    try {
      await authService.updateDisplayName(user, v.displayName);
      setDisplayName(v.displayName.trim());
      setToast('Profile updated');
    } catch (e) {
      setError(friendlyError(e));
    }
  });

  return (
    <View style={{flex: 1, backgroundColor: theme.colors.background}}>
      <ScreenContainer hasHeader>
        <List.Item title="Email" description={user?.email ?? ''} left={p => <List.Icon {...p} icon="email-outline" />} />
        <Divider style={{marginBottom: 16}} />
        <FormTextField control={control} name="displayName" label="Display name" testID="profile-name" />
        <HelperText type="error" visible={!!error}>{error}</HelperText>
        <Button mode="contained" onPress={() => save()} loading={isSubmitting} disabled={!isDirty || isSubmitting} testID="profile-save">
          Save changes
        </Button>

        <Text variant="titleMedium" style={{marginTop: 32, marginBottom: 8}}>Theme</Text>
        <SegmentedButtons
          value={themeMode}
          onValueChange={v => setThemeMode(v as ThemeMode)}
          buttons={[
            {value: 'light', label: 'Light', icon: 'white-balance-sunny'},
            {value: 'dark', label: 'Dark', icon: 'weather-night'},
            {value: 'system', label: 'System', icon: 'cellphone'},
          ]}
        />

        <Text variant="titleMedium" style={{marginTop: 32, marginBottom: 4}}>Checklists</Text>
        <List.Item
          title="Move completed items to the bottom"
          description="Default for new checklists"
          right={() => <Switch value={moveCompleted} onValueChange={setMoveCompleted} testID="pref-move-completed" />}
        />

        {__DEV__ && (
          <View style={{marginTop: 32}}>
            <Text variant="titleMedium" style={{marginBottom: 8}}>Developer</Text>
            <Button mode="outlined" icon="database-check" onPress={runSelfTest} loading={testing} disabled={testing} testID="selftest">
              Run Firestore self-test
            </Button>
            {steps.map((s, i) => (
              <Text key={i} testID="selftest-step" style={{marginTop: 4, color: s.ok ? theme.colors.primary : theme.colors.error}}>
                {s.ok ? 'PASS' : 'FAIL'} {s.name}{s.detail ? ` - ${s.detail}` : ''}
              </Text>
            ))}
            {steps.length > 0 && !testing && <Text testID="selftest-done" style={{marginTop: 4}}>DONE</Text>}
          </View>
        )}

        <Button mode="outlined" icon="logout" style={{marginTop: 40}} onPress={() => authService.logout()} testID="logout">
          Log out
        </Button>
      </ScreenContainer>
      <Snackbar visible={!!toast} onDismiss={() => setToast('')} duration={2500}>{toast}</Snackbar>
    </View>
  );
}
