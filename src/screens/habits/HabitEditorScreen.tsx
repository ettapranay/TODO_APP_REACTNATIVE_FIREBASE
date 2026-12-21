import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, AppState, ScrollView, StyleSheet, TextInput, View} from 'react-native';
import {Appbar, Button, Chip, Dialog, Menu, Portal, Snackbar, Text, useTheme} from 'react-native-paper';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {ConflictError} from '../../models/common';
import type {Habit, HabitFrequency, HabitInput} from '../../models/habit';
import {habitsService} from '../../services/habits/habitsService';
import {OrgPickerDialog} from '../../components/OrgDialogs';
import {useOrganization} from '../../hooks/useOrganization';
import {foldersService, nameOf} from '../../services/organization/organizationService';
import {ORG_COLORS, orgColor} from '../../theme/noteColors';
import {friendlyError} from '../../utils/firebaseErrors';

type Props = NativeStackScreenProps<MainStackParamList, 'HabitEditor'>;
type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
type Draft = {title: string; description: string; frequency: HabitFrequency; byWeekday: number[]; byMonthday: number[]; color: string};

export function HabitEditorScreen({route, navigation}: Props) {
  const habitId = route.params?.habitId;
  const theme = useTheme();
  const [habit, setHabit] = useState<Habit | null>(null);
  const [loading, setLoading] = useState(!!habitId);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!habitId) return;
    setLoading(true);
    setError('');
    try {
      const h = await habitsService.get(habitId);
      if (!h) setError('This habit no longer exists.');
      setHabit(h);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [habitId]);
  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <View style={[styles.center, {backgroundColor: theme.colors.background}]}><ActivityIndicator /></View>;
  if (error || (habitId && !habit)) {
    return (
      <View style={[styles.center, {backgroundColor: theme.colors.background}]}>
        <Text style={{marginBottom: 12}}>{error || 'Habit not found'}</Text>
        <Button mode="contained" onPress={habitId ? load : () => navigation.goBack()}>{habitId ? 'Retry' : 'Close'}</Button>
        <Button onPress={() => navigation.goBack()}>Back</Button>
      </View>
    );
  }
  return <EditorBody initial={habit} navigation={navigation} />;
}

function EditorBody({initial, navigation}: {initial: Habit | null; navigation: Props['navigation']}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const org = useOrganization();

  const idRef = useRef<string | null>(initial?.id ?? null);
  const versionRef = useRef(initial?.version ?? 0);
  const folderRef = useRef(initial?.folderId ?? null);
  const [folderId, setFolderIdState] = useState<string | null>(initial?.folderId ?? null);
  const entriesRef = useRef(initial?.entries ?? []);
  const initialDraft: Draft = {
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    frequency: initial?.frequency ?? 'daily',
    byWeekday: initial?.byWeekday ?? [],
    byMonthday: initial?.byMonthday ?? [],
    color: initial?.color ?? ORG_COLORS[0],
  };
  const [draft, setDraftState] = useState<Draft>(initialDraft);
  const draftRef = useRef<Draft>(initialDraft);
  const [menu, setMenu] = useState(false);
  const [dlg, setDlg] = useState<'trash' | 'folder' | null>(null);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [banner, setBanner] = useState('');

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRef = useRef(false);
  const pendingRef = useRef(false);
  const dirtyRef = useRef(false);
  const leavingRef = useRef(false);
  const lastSavedKey = useRef('');

  const snapshot = (): HabitInput => ({
    title: draftRef.current.title,
    description: draftRef.current.description,
    frequency: draftRef.current.frequency,
    byWeekday: draftRef.current.byWeekday,
    byMonthday: draftRef.current.byMonthday,
    color: draftRef.current.color,
    folderId: folderRef.current,
    entries: entriesRef.current,
  });
  const isEmpty = (s: HabitInput) => !(s.title ?? '').trim();

  const persist = useCallback(async () => {
    if (savingRef.current) {
      pendingRef.current = true;
      return;
    }
    savingRef.current = true;
    setStatus('saving');
    try {
      do {
        pendingRef.current = false;
        const snap = snapshot();
        const key = JSON.stringify(snap);
        if (key === lastSavedKey.current) continue;
        try {
          if (!idRef.current) {
            if (isEmpty(snap)) continue;
            idRef.current = await habitsService.create(snap);
            versionRef.current = 1;
          } else {
            await habitsService.update(idRef.current, snap, versionRef.current);
            versionRef.current += 1;
          }
        } catch (e) {
          if (!(e instanceof ConflictError)) throw e;
          idRef.current = await habitsService.create({...snap, title: `${snap.title || 'Untitled habit'} (conflict copy)`});
          versionRef.current = 1;
          setBanner('This habit was changed elsewhere. Your edits were saved as a copy.');
        }
        lastSavedKey.current = key;
        dirtyRef.current = false;
      } while (pendingRef.current);
      setStatus('saved');
    } catch (e) {
      setStatus('error');
      setBanner(`Could not save: ${friendlyError(e)}`);
    } finally {
      savingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const schedule = useCallback(
    (delay = 700) => {
      dirtyRef.current = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(persist, delay);
    },
    [persist],
  );
  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (dirtyRef.current || pendingRef.current || savingRef.current) {
      await persist();
      while (savingRef.current) await new Promise<void>(r => setTimeout(() => r(), 50));
    }
  }, [persist]);

  useEffect(() => {
    const unsub = navigation.addListener('beforeRemove', e => {
      if (leavingRef.current || !(dirtyRef.current || savingRef.current)) return;
      e.preventDefault();
      leavingRef.current = true;
      flush().finally(() => navigation.dispatch(e.data.action));
    });
    const sub = AppState.addEventListener('change', s => {
      if (s !== 'active') flush();
    });
    return () => {
      unsub();
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [navigation, flush]);

  const update = (patch: Partial<Draft>, delay?: number) => {
    draftRef.current = {...draftRef.current, ...patch};
    setDraftState(draftRef.current);
    schedule(delay);
  };
  const setFolder = (id: string | null) => {
    folderRef.current = id;
    setFolderIdState(id);
    schedule(100);
  };

  const toggleWeekday = (d: number) => {
    const has = draft.byWeekday.includes(d);
    update({byWeekday: has ? draft.byWeekday.filter(x => x !== d) : [...draft.byWeekday, d].sort()}, 200);
  };
  const setMonthday = (d: number) => update({byMonthday: [d]}, 200);

  const leave = () => {
    leavingRef.current = true;
    navigation.goBack();
  };
  const trash = async () => {
    try {
      await flush();
      if (idRef.current) {
        const h = await habitsService.get(idRef.current);
        if (h) await habitsService.moveToTrash(h);
      }
      leave();
    } catch (e) {
      setBanner(friendlyError(e));
    }
  };
  const toggleArchive = async () => {
    try {
      await flush();
      if (!idRef.current) return;
      const h = await habitsService.get(idRef.current);
      if (h) await (h.isArchived ? habitsService.unarchive(h) : habitsService.archive(h));
      leave();
    } catch (e) {
      setBanner(friendlyError(e));
    }
  };

  const statusText = status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : status === 'error' ? 'Not saved' : '';
  const textColor = theme.colors.onSurface;

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header statusBarHeight={insets.top}>
        <Appbar.BackAction onPress={() => navigation.goBack()} testID="hb-back" />
        <Appbar.Content title={statusText} titleStyle={styles.status} />
        <Menu visible={menu} onDismiss={() => setMenu(false)} anchor={<Appbar.Action icon="dots-vertical" onPress={() => setMenu(true)} testID="hb-more" accessibilityLabel="More actions" />}>
          <Menu.Item leadingIcon="folder-outline" title="Move to folder…" onPress={() => { setMenu(false); setDlg('folder'); }} />
          {idRef.current && (
            <Menu.Item leadingIcon={initial?.isArchived ? 'archive-off-outline' : 'archive-outline'} title={initial?.isArchived ? 'Unarchive' : 'Archive'}
              onPress={() => { setMenu(false); toggleArchive(); }} />
          )}
          <Menu.Item leadingIcon="delete-outline" title="Move to trash" testID="hb-trash" onPress={() => { setMenu(false); setDlg('trash'); }} />
        </Menu>
      </Appbar.Header>
      <ScrollView contentContainerStyle={{paddingBottom: 32}} keyboardShouldPersistTaps="handled">
        <TextInput disableFullscreenUI value={draft.title} onChangeText={t => update({title: t})} placeholder="Habit title" placeholderTextColor={theme.colors.outline}
          style={[styles.title, {color: textColor}]} maxLength={300} testID="hb-title" />
        <TextInput disableFullscreenUI value={draft.description} onChangeText={t => update({description: t})} placeholder="Description (optional)" placeholderTextColor={theme.colors.outline}
          style={[styles.desc, {color: theme.colors.onSurfaceVariant}]} multiline maxLength={2000} testID="hb-description" />

        <Text variant="labelLarge" style={styles.sectionLabel}>Frequency</Text>
        <View style={styles.chipsRow}>
          {(['daily', 'weekly', 'monthly'] as HabitFrequency[]).map(f => (
            <Chip key={f} selected={draft.frequency === f} onPress={() => update({frequency: f}, 100)} style={styles.chip} testID={`hb-freq-${f}`}>
              {f[0].toUpperCase() + f.slice(1)}
            </Chip>
          ))}
        </View>

        {draft.frequency === 'weekly' && (
          <>
            <Text variant="labelLarge" style={styles.sectionLabel}>Which days</Text>
            <View style={styles.chipsRow}>
              {WEEKDAYS.map((label, i) => (
                <Chip key={i} selected={draft.byWeekday.includes(i)} onPress={() => toggleWeekday(i)} style={styles.chip} testID={`hb-weekday-${i}`}>{label}</Chip>
              ))}
            </View>
          </>
        )}
        {draft.frequency === 'monthly' && (
          <>
            <Text variant="labelLarge" style={styles.sectionLabel}>Day of month</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
              {Array.from({length: 31}, (_, i) => i + 1).map(d => (
                <Chip key={d} selected={draft.byMonthday.includes(d)} onPress={() => setMonthday(d)} style={styles.chip} testID={`hb-monthday-${d}`}>{d}</Chip>
              ))}
            </ScrollView>
          </>
        )}

        <Text variant="labelLarge" style={styles.sectionLabel}>Color</Text>
        <View style={styles.chipsRow}>
          {ORG_COLORS.map(c => (
            <Chip key={c} selected={orgColor(draft.color) === c} onPress={() => update({color: c}, 100)} style={[styles.swatch, {backgroundColor: c}]} testID={`hb-color-${c}`}>{' '}</Chip>
          ))}
        </View>

        {nameOf(org.folders, folderId) && (
          <View style={{paddingHorizontal: 16, paddingVertical: 4}}>
            <Chip compact icon="folder-outline" onPress={() => setDlg('folder')} testID="hb-folder-chip">{nameOf(org.folders, folderId)}</Chip>
          </View>
        )}
      </ScrollView>

      <OrgPickerDialog visible={dlg === 'folder'} title="Move to folder" noneLabel="No folder" items={org.folders} value={folderId} onDismiss={() => setDlg(null)} onPick={setFolder}
        onCreate={async (name, c) => { const id = await foldersService.create({name, color: c}); await org.reload(); return id; }} />
      <Portal>
        <Dialog visible={dlg === 'trash'} onDismiss={() => setDlg(null)}>
          <Dialog.Title>Move to trash?</Dialog.Title>
          <Dialog.Content><Text>You can restore it from the trash later.</Text></Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDlg(null)}>Cancel</Button>
            <Button onPress={() => { setDlg(null); trash(); }} testID="hb-confirm-trash">Move</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!banner} onDismiss={() => setBanner('')} duration={5000} action={{label: 'OK', onPress: () => setBanner('')}}>{banner}</Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  status: {fontSize: 13, opacity: 0.7},
  title: {fontSize: 24, fontWeight: '600', paddingHorizontal: 16, paddingVertical: 8},
  desc: {fontSize: 15, paddingHorizontal: 16, paddingVertical: 4},
  sectionLabel: {marginHorizontal: 16, marginTop: 12, marginBottom: 6},
  chipsRow: {flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12},
  chip: {margin: 4},
  swatch: {margin: 4, width: 36, height: 36, borderRadius: 18},
});
