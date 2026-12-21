import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, AppState, FlatList, Pressable, ScrollView, StyleSheet, TextInput, View} from 'react-native';
import {Appbar, Button, Chip, Dialog, Menu, Portal, ProgressBar, Snackbar, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {ConflictError} from '../../models/common';
import type {Goal, GoalInput, GoalProgressMode, GoalStatus} from '../../models/goal';
import type {Task} from '../../models/task';
import {goalsService} from '../../services/goals/goalsService';
import {tasksRepository} from '../../repositories';
import {FieldRow, pickDateTime} from '../../components/DateTimeField';
import {OrgPickerDialog} from '../../components/OrgDialogs';
import {useOrganization} from '../../hooks/useOrganization';
import {foldersService, nameOf} from '../../services/organization/organizationService';
import {clampPercent, progressFromTasks} from '../../utils/goals';
import {friendlyError} from '../../utils/firebaseErrors';

type Props = NativeStackScreenProps<MainStackParamList, 'GoalEditor'>;
type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
type Draft = {
  title: string;
  description: string;
  targetDate: Date | null;
  status: GoalStatus;
  progressMode: GoalProgressMode;
  manualProgressPercent: number;
  linkedTaskIds: string[];
};

export function GoalEditorScreen({route, navigation}: Props) {
  const goalId = route.params?.goalId;
  const theme = useTheme();
  const [goal, setGoal] = useState<Goal | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [g, allTasks] = await Promise.all([goalId ? goalsService.get(goalId) : Promise.resolve(null), tasksRepository.listEverything()]);
      if (goalId && !g) setError('This goal no longer exists.');
      setGoal(g);
      setTasks(allTasks);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [goalId]);
  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <View style={[styles.center, {backgroundColor: theme.colors.background}]}><ActivityIndicator /></View>;
  if (error || (goalId && !goal)) {
    return (
      <View style={[styles.center, {backgroundColor: theme.colors.background}]}>
        <Text style={{marginBottom: 12}}>{error || 'Goal not found'}</Text>
        <Button mode="contained" onPress={goalId ? load : () => navigation.goBack()}>{goalId ? 'Retry' : 'Close'}</Button>
        <Button onPress={() => navigation.goBack()}>Back</Button>
      </View>
    );
  }
  return <EditorBody initial={goal} tasks={tasks} navigation={navigation} />;
}

function EditorBody({initial, tasks, navigation}: {initial: Goal | null; tasks: Task[]; navigation: Props['navigation']}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const org = useOrganization();

  const idRef = useRef<string | null>(initial?.id ?? null);
  const versionRef = useRef(initial?.version ?? 0);
  const folderRef = useRef(initial?.folderId ?? null);
  const [folderId, setFolderIdState] = useState<string | null>(initial?.folderId ?? null);
  const initialDraft: Draft = {
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    targetDate: initial?.targetDate ?? null,
    status: initial?.status ?? 'active',
    progressMode: initial?.progressMode ?? 'manual',
    manualProgressPercent: initial?.manualProgressPercent ?? 0,
    linkedTaskIds: initial?.linkedTaskIds ?? [],
  };
  const [draft, setDraftState] = useState<Draft>(initialDraft);
  const draftRef = useRef<Draft>(initialDraft);
  const [menu, setMenu] = useState(false);
  const [dlg, setDlg] = useState<'trash' | 'folder' | 'tasks' | null>(null);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [banner, setBanner] = useState('');

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRef = useRef(false);
  const pendingRef = useRef(false);
  const dirtyRef = useRef(false);
  const leavingRef = useRef(false);
  const lastSavedKey = useRef('');

  const snapshot = (): GoalInput => ({
    title: draftRef.current.title,
    description: draftRef.current.description,
    targetDate: draftRef.current.targetDate,
    status: draftRef.current.status,
    progressMode: draftRef.current.progressMode,
    manualProgressPercent: draftRef.current.manualProgressPercent,
    linkedTaskIds: draftRef.current.linkedTaskIds,
    folderId: folderRef.current,
  });
  const isEmpty = (s: GoalInput) => !(s.title ?? '').trim();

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
            idRef.current = await goalsService.create(snap);
            versionRef.current = 1;
          } else {
            await goalsService.update(idRef.current, snap, versionRef.current);
            versionRef.current += 1;
          }
        } catch (e) {
          if (!(e instanceof ConflictError)) throw e;
          idRef.current = await goalsService.create({...snap, title: `${snap.title || 'Untitled goal'} (conflict copy)`});
          versionRef.current = 1;
          setBanner('This goal was changed elsewhere. Your edits were saved as a copy.');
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

  const toggleTask = (taskId: string) => {
    const has = draft.linkedTaskIds.includes(taskId);
    update({linkedTaskIds: has ? draft.linkedTaskIds.filter(id => id !== taskId) : [...draft.linkedTaskIds, taskId]}, 200);
  };

  const leave = () => {
    leavingRef.current = true;
    navigation.goBack();
  };
  const trash = async () => {
    try {
      await flush();
      if (idRef.current) {
        const g = await goalsService.get(idRef.current);
        if (g) await goalsService.moveToTrash(g);
      }
      leave();
    } catch (e) {
      setBanner(friendlyError(e));
    }
  };

  const pct = draft.progressMode === 'manual' ? clampPercent(draft.manualProgressPercent) : progressFromTasks(draft.linkedTaskIds, tasks);
  const statusText = status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : status === 'error' ? 'Not saved' : '';
  const textColor = theme.colors.onSurface;

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header statusBarHeight={insets.top}>
        <Appbar.BackAction onPress={() => navigation.goBack()} testID="gl-back" />
        <Appbar.Content title={statusText} titleStyle={styles.status} />
        <Menu visible={menu} onDismiss={() => setMenu(false)} anchor={<Appbar.Action icon="dots-vertical" onPress={() => setMenu(true)} testID="gl-more" accessibilityLabel="More actions" />}>
          <Menu.Item leadingIcon="folder-outline" title="Move to folder…" onPress={() => { setMenu(false); setDlg('folder'); }} />
          <Menu.Item leadingIcon="delete-outline" title="Move to trash" testID="gl-trash" onPress={() => { setMenu(false); setDlg('trash'); }} />
        </Menu>
      </Appbar.Header>
      <ScrollView contentContainerStyle={{paddingBottom: 32}} keyboardShouldPersistTaps="handled">
        <TextInput disableFullscreenUI value={draft.title} onChangeText={t => update({title: t})} placeholder="Goal title" placeholderTextColor={theme.colors.outline}
          style={[styles.title, {color: textColor}]} maxLength={300} testID="gl-title" />
        <TextInput disableFullscreenUI value={draft.description} onChangeText={t => update({description: t})} placeholder="Description (optional)" placeholderTextColor={theme.colors.outline}
          style={[styles.desc, {color: theme.colors.onSurfaceVariant}]} multiline maxLength={2000} testID="gl-description" />

        <View style={{paddingHorizontal: 4}}>
          <FieldRow icon="calendar-outline" label="Target date" valueText={draft.targetDate?.toLocaleDateString()} onClear={() => update({targetDate: null}, 100)}
            onPress={() => pickDateTime('date', draft.targetDate ?? new Date(), d => update({targetDate: d}, 100))} testID="gl-target-date" />
        </View>

        <Text variant="labelLarge" style={styles.sectionLabel}>Status</Text>
        <View style={styles.chipsRow}>
          {(['active', 'completed', 'abandoned'] as GoalStatus[]).map(s => (
            <Chip key={s} selected={draft.status === s} onPress={() => update({status: s}, 100)} style={styles.chip} testID={`gl-status-${s}`}>
              {s[0].toUpperCase() + s.slice(1)}
            </Chip>
          ))}
        </View>

        <Text variant="labelLarge" style={styles.sectionLabel}>Progress</Text>
        <View style={styles.chipsRow}>
          <Chip selected={draft.progressMode === 'manual'} onPress={() => update({progressMode: 'manual'}, 100)} style={styles.chip} testID="gl-mode-manual">Manual</Chip>
          <Chip selected={draft.progressMode === 'fromTasks'} onPress={() => update({progressMode: 'fromTasks'}, 100)} style={styles.chip} testID="gl-mode-tasks">From linked tasks</Chip>
        </View>
        <View style={{paddingHorizontal: 16, marginTop: 8}}>
          <Text variant="labelLarge" testID="gl-progress-pct">{pct}%</Text>
          <ProgressBar progress={pct / 100} style={styles.bar} />
        </View>

        {draft.progressMode === 'manual' ? (
          <View style={[styles.chipsRow, {alignItems: 'center'}]}>
            <Pressable onPress={() => update({manualProgressPercent: clampPercent(draft.manualProgressPercent - 5)}, 100)} hitSlop={8} testID="gl-pct-minus">
              <MaterialDesignIcons name="minus-circle-outline" size={28} color={theme.colors.onSurfaceVariant} />
            </Pressable>
            <Text variant="titleMedium" style={{marginHorizontal: 16}}>{draft.manualProgressPercent}%</Text>
            <Pressable onPress={() => update({manualProgressPercent: clampPercent(draft.manualProgressPercent + 5)}, 100)} hitSlop={8} testID="gl-pct-plus">
              <MaterialDesignIcons name="plus-circle-outline" size={28} color={theme.colors.onSurfaceVariant} />
            </Pressable>
          </View>
        ) : (
          <View style={{paddingHorizontal: 16}}>
            <Button mode="outlined" icon="format-list-checks" onPress={() => setDlg('tasks')} testID="gl-pick-tasks">
              {draft.linkedTaskIds.length ? `${draft.linkedTaskIds.length} task(s) linked` : 'Link tasks'}
            </Button>
          </View>
        )}

        {nameOf(org.folders, folderId) && (
          <View style={{paddingHorizontal: 16, paddingVertical: 12}}>
            <Chip compact icon="folder-outline" onPress={() => setDlg('folder')} testID="gl-folder-chip">{nameOf(org.folders, folderId)}</Chip>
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
            <Button onPress={() => { setDlg(null); trash(); }} testID="gl-confirm-trash">Move</Button>
          </Dialog.Actions>
        </Dialog>
        <Dialog visible={dlg === 'tasks'} onDismiss={() => setDlg(null)} style={{maxHeight: '80%'}}>
          <Dialog.Title>Link tasks</Dialog.Title>
          <Dialog.ScrollArea>
            <FlatList
              data={tasks}
              keyExtractor={t => t.id}
              renderItem={({item}) => (
                <Pressable style={styles.taskRow} onPress={() => toggleTask(item.id)} testID={`gl-task-${item.id}`}>
                  <MaterialDesignIcons
                    name={draft.linkedTaskIds.includes(item.id) ? 'checkbox-marked' : 'checkbox-blank-outline'}
                    size={24}
                    color={draft.linkedTaskIds.includes(item.id) ? theme.colors.primary : theme.colors.onSurfaceVariant}
                  />
                  <Text style={{marginLeft: 12, flex: 1}} numberOfLines={1}>{item.title || 'Untitled task'}</Text>
                </Pressable>
              )}
              ListEmptyComponent={<Text style={{padding: 16}}>No tasks yet.</Text>}
            />
          </Dialog.ScrollArea>
          <Dialog.Actions>
            <Button onPress={() => setDlg(null)} testID="gl-tasks-done">Done</Button>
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
  bar: {height: 8, borderRadius: 4, marginTop: 6},
  taskRow: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10},
});
