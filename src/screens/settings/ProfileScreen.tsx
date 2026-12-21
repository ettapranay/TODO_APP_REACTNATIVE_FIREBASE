import React, {useState} from 'react';
import {Pressable, View} from 'react-native';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import type {SortField} from '../../models/common';
import {NOTE_COLORS, noteBackground} from '../../theme/noteColors';
import {Button, Dialog, Divider, HelperText, List, Portal, SegmentedButtons, Snackbar, Switch, Text, useTheme} from 'react-native-paper';
import {FilterChip} from '../../components/FilterChip';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {runFirestoreSelfTest, type StepResult} from '../../dev/firestoreSelfTest';
import {tasksRepository} from '../../repositories';
import {ReminderSettings} from '../../components/ReminderSettings';
import {editNewestNoteAsOtherDevice} from '../../dev/otherDevice';
import {createStressNotes, deleteStressNotes, measureStress} from '../../dev/stress';
import {syncRuntime} from '../../sync/runtime';
import {FormTextField} from '../../components/FormTextField';
import {ScreenContainer} from '../../components/ScreenContainer';
import {authService} from '../../services/auth/authService';
import {appLockService} from '../../services/applock/appLockService';
import {backupService} from '../../services/backup/backupService';
import {useAuthStore} from '../../store/authStore';
import {useNotesStore} from '../../store/notesStore';
import {useSettingsStore, type ThemeMode} from '../../store/settingsStore';
import {friendlyError} from '../../utils/firebaseErrors';
import {RETENTION_OPTIONS} from '../../utils/trash';
import {profileSchema, type ProfileForm} from '../../utils/validation';

type Props = NativeStackScreenProps<MainStackParamList, 'Profile'>;

export function ProfileScreen({navigation}: Props) {
  const theme = useTheme();
  const user = useAuthStore(s => s.user);
  const uid = user?.uid;
  const displayName = useAuthStore(s => s.displayName);
  const setDisplayName = useAuthStore(s => s.setDisplayName);
  const {themeMode, setThemeMode} = useSettingsStore();
  const defaultColor = useSettingsStore(s => s.defaultNoteColor);
  const setDefaultColor = useSettingsStore(s => s.setDefaultNoteColor);
  const defaultSort = useSettingsStore(s => s.defaultSort);
  const setDefaultSort = useSettingsStore(s => s.setDefaultSort);
  const moveCompleted = useSettingsStore(s => s.moveCompletedChecklistItems);
  const setMoveCompleted = useSettingsStore(s => s.setMoveCompletedChecklistItems);
  const retention = useSettingsStore(s => s.trashRetentionDays);
  const setRetention = useSettingsStore(s => s.setTrashRetentionDays);
  const appLockEnabled = useSettingsStore(s => s.appLockEnabled);
  const setAppLockEnabled = useSettingsStore(s => s.setAppLockEnabled);
  const [confirmUnlock, setConfirmUnlock] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [backupBusy, setBackupBusy] = useState<'export' | 'import' | null>(null);

  const toggleAppLock = (v: boolean) => {
    if (v) {
      navigation.navigate('SetPin', {mode: 'create'});
      return;
    }
    setConfirmUnlock(true);
  };
  const confirmDisableLock = async () => {
    setConfirmUnlock(false);
    if (uid) await appLockService.clearPin(uid);
    setAppLockEnabled(false);
  };

  const exportBackup = async () => {
    setBackupBusy('export');
    try {
      await backupService.exportToFile();
    } catch (e) {
      setToast(`Export failed: ${friendlyError(e)}`);
    } finally {
      setBackupBusy(null);
    }
  };
  const importBackup = async () => {
    setBackupBusy('import');
    try {
      const result = await backupService.importFromFile();
      if (result) setToast(`Imported ${result.created} item(s)${result.failed ? `, ${result.failed} failed${result.firstError ? ` (${result.firstError})` : ''}` : ''}.`);
    } catch (e) {
      setToast(`Import failed: ${friendlyError(e)}`);
    } finally {
      setBackupBusy(null);
    }
  };
  const {control, handleSubmit, formState: {isSubmitting, isDirty}} = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    values: {displayName},
  });

  const [steps, setSteps] = useState<StepResult[]>([]);
  const [testing, setTesting] = useState(false);
  const [devMsg, setDevMsg] = useState('');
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

        <Text variant="titleMedium" style={{marginTop: 32, marginBottom: 4}}>Notes</Text>
        <Text variant="bodySmall" style={{color: theme.colors.onSurfaceVariant, marginBottom: 8}}>
          Colour for new notes
        </Text>
        <View style={{flexDirection: 'row', flexWrap: 'wrap'}} testID="pref-note-colors">
          {NOTE_COLORS.map(c => {
            const bg = noteBackground(c.key, theme.dark, theme.colors.surfaceVariant);
            const selected = defaultColor === c.key;
            return (
              <Pressable
                key={c.key}
                onPress={() => setDefaultColor(c.key)}
                accessibilityRole="radio"
                accessibilityState={{selected}}
                accessibilityLabel={`${c.label} note colour`}
                testID={`pref-color-${c.key}`}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  margin: 4,
                  backgroundColor: bg,
                  borderWidth: selected ? 3 : 1,
                  borderColor: selected ? theme.colors.primary : theme.colors.outline,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                {selected && <MaterialDesignIcons name="check" size={20} color={theme.colors.primary} />}
              </Pressable>
            );
          })}
        </View>
        <Text variant="bodySmall" style={{color: theme.colors.onSurfaceVariant, marginTop: 12, marginBottom: 8}}>
          Sort notes by
        </Text>
        <View style={{flexDirection: 'row', flexWrap: 'wrap', rowGap: 8}} accessibilityRole="radiogroup">
          {(
            [
              ['updatedAt', 'Modified'],
              ['createdAt', 'Created'],
              ['title', 'A-Z'],
            ] as [SortField, string][]
          ).map(([value, label]) => (
            <FilterChip
              key={value}
              selected={defaultSort === value}
              testID={`pref-sort-${value}`}
              onPress={() => {
                setDefaultSort(value);
                useNotesStore.setState({sort: value}); // the notes list reloads with it when you go back to it
              }}>
              {label}
            </FilterChip>
          ))}
        </View>

        <Text variant="titleMedium" style={{marginTop: 32, marginBottom: 4}}>Checklists</Text>
        <List.Item
          title="Move completed items to the bottom"
          titleNumberOfLines={3}
          description="Default for new checklists"
          descriptionNumberOfLines={3}
          right={() => <Switch value={moveCompleted} onValueChange={setMoveCompleted} testID="pref-move-completed" />}
        />

        <Text variant="titleMedium" style={{marginTop: 24, marginBottom: 4}}>Trash</Text>
        <Text variant="bodySmall" style={{color: theme.colors.onSurfaceVariant, marginBottom: 8}}>
          Deleted items are removed for good after this many days (7, 14, 30, 60 or 90).
        </Text>
        <View style={{flexDirection: 'row', flexWrap: 'wrap', rowGap: 8}} accessibilityRole="radiogroup">
          {RETENTION_OPTIONS.map(d => (
            <FilterChip key={d} selected={retention === d} onPress={() => setRetention(d)} testID={`retention-${d}`}>
              {`${d} days`}
            </FilterChip>
          ))}
        </View>

        <Text variant="titleMedium" style={{marginTop: 24, marginBottom: 4}}>Security</Text>
        <List.Item
          title="App lock"
          description="Require a PIN when the app is (re)opened"
          right={() => <Switch value={appLockEnabled} onValueChange={toggleAppLock} testID="pref-app-lock" />}
        />
        {appLockEnabled && (
          <Button mode="outlined" icon="lock-reset" style={{marginTop: 4, alignSelf: 'flex-start'}} onPress={() => navigation.navigate('SetPin', {mode: 'change'})} testID="change-pin">
            Change PIN
          </Button>
        )}

        <Text variant="titleMedium" style={{marginTop: 24, marginBottom: 4}}>Backup & restore</Text>
        <Text variant="bodySmall" style={{color: theme.colors.onSurfaceVariant, marginBottom: 8}}>
          Export everything (notes, tasks, checklists, habits, goals, projects, events - not trash) as one JSON file, or import a
          previously exported file. Importing always adds new copies; it never overwrites what you already have.
        </Text>
        <View style={{flexDirection: 'row', gap: 8, flexWrap: 'wrap'}}>
          <Button mode="outlined" icon="export" onPress={exportBackup} loading={backupBusy === 'export'} disabled={!!backupBusy} testID="export-backup">
            Export backup
          </Button>
          <Button mode="outlined" icon="import" onPress={importBackup} loading={backupBusy === 'import'} disabled={!!backupBusy} testID="import-backup">
            Import backup
          </Button>
        </View>

        <ReminderSettings />

        {__DEV__ && (
          <View style={{marginTop: 32}}>
            <Text variant="titleMedium" style={{marginBottom: 8}}>Developer</Text>
            <Button mode="outlined" icon="database-check" onPress={runSelfTest} loading={testing} disabled={testing} testID="selftest">
              Run Firestore self-test
            </Button>
            <Button mode="outlined" icon="pause-circle-outline" style={{marginTop: 8}} onPress={() => { syncRuntime.paused = !syncRuntime.paused; setDevMsg(syncRuntime.paused ? 'Sync PAUSED' : 'Sync resumed'); if (!syncRuntime.paused) void syncRuntime.syncNow(); }} testID="dev-pause">
              Pause / resume sync
            </Button>
            <Button mode="outlined" icon="cellphone-arrow-down" style={{marginTop: 8}} onPress={() => editNewestNoteAsOtherDevice().then(setDevMsg, e => setDevMsg(`FAILED: ${e.message}`))} testID="dev-other-device">
              Edit newest note as other device
            </Button>
            <Button
              mode="outlined"
              icon="bell-plus-outline"
              style={{marginTop: 8}}
              onPress={() => {
                const n = String(Date.now()).slice(-4);
                const at = Date.now() + 60_000;
                tasksRepository
                  .create({title: `Reminder test ${n}`, description: 'dev reminder', dueDate: new Date(at + 120_000), reminderAt: new Date(at), priority: 'high'})
                  .then(() => setDevMsg(`Task "Reminder test ${n}" created, reminder in 60 s`), e => setDevMsg(`FAILED: ${e.message}`));
              }}
              testID="dev-reminder-task">
              Create task, reminder in 1 min
            </Button>
            <Button mode="outlined" icon="speedometer" style={{marginTop: 8}} onPress={() => { setDevMsg('creating 300 notes…'); createStressNotes(300).then(setDevMsg, e => setDevMsg(`FAILED: ${e.message}`)); }} testID="dev-stress-create">
              Stress: create 300 notes
            </Button>
            <Button mode="outlined" icon="timer-outline" style={{marginTop: 8}} onPress={() => measureStress().then(setDevMsg, e => setDevMsg(`FAILED: ${e.message}`))} testID="dev-stress-measure">
              Stress: measure search and list
            </Button>
            <Button mode="outlined" icon="delete-sweep-outline" style={{marginTop: 8}} onPress={() => { setDevMsg('deleting…'); deleteStressNotes().then(setDevMsg, e => setDevMsg(`FAILED: ${e.message}`)); }} testID="dev-stress-delete">
              Stress: delete the stress notes
            </Button>
            {!!devMsg && <Text testID="dev-msg" style={{marginTop: 4}}>{devMsg}</Text>}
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
      <Portal>
        <Dialog visible={confirmUnlock} onDismiss={() => setConfirmUnlock(false)}>
          <Dialog.Title>Turn off app lock?</Dialog.Title>
          <Dialog.Content>
            <Text>Your PIN will be forgotten. Anyone who opens the app will reach your notes and tasks directly.</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirmUnlock(false)}>Cancel</Button>
            <Button onPress={() => void confirmDisableLock()} testID="confirm-disable-lock">Turn off</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}
