import React, {useCallback, useMemo, useState} from 'react';
import {ActivityIndicator, FlatList, ScrollView, StyleSheet, View} from 'react-native';
import {Appbar, Button, Chip, Dialog, IconButton, List, Menu, Portal, Snackbar, Text, useTheme} from 'react-native-paper';
import {FilterChip} from '../../components/FilterChip';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {ConflictError} from '../../models/common';
import {trashService} from '../../services/trash/trashService';
import {useSettingsStore} from '../../store/settingsStore';
import {useNotesStore} from '../../store/notesStore';
import {countByKind, daysLeftLabel, KIND_LABEL, type TrashEntry, type TrashKind} from '../../utils/trash';
import {friendlyError} from '../../utils/firebaseErrors';

type Props = NativeStackScreenProps<MainStackParamList, 'Trash'>;
type Filter = 'all' | TrashKind;
const ICON: Record<TrashKind, string> = {
  note: 'note-text-outline',
  task: 'check-circle-outline',
  checklist: 'checkbox-multiple-marked-outline',
  folder: 'folder-outline',
  category: 'shape-outline',
  habit: 'calendar-check-outline',
  goal: 'target',
  project: 'view-column-outline',
  event: 'calendar-outline',
};
const FILTERS: {key: Filter; label: string}[] = [
  {key: 'all', label: 'All'},
  {key: 'note', label: 'Notes'},
  {key: 'task', label: 'Tasks'},
  {key: 'checklist', label: 'Checklists'},
  {key: 'folder', label: 'Folders'},
  {key: 'category', label: 'Categories'},
  {key: 'habit', label: 'Habits'},
  {key: 'goal', label: 'Goals'},
  {key: 'project', label: 'Projects'},
  {key: 'event', label: 'Events'},
];
const fmtDate = (d: Date) => d.toLocaleDateString(undefined, {day: 'numeric', month: 'short'});

/** One trash for everything: notes, tasks, checklists, folders and categories. */
export function TrashScreen({navigation}: Props) {
  const theme = useTheme();
  const retention = useSettingsStore(s => s.trashRetentionDays);
  const [entries, setEntries] = useState<TrashEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState<{type: 'one'; entry: TrashEntry} | {type: 'all'} | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      setEntries(await trashService.list());
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoaded(true);
      setRefreshing(false);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));
  useOnRemoteChange(() => void load());

  const counts = useMemo(() => countByKind(entries), [entries]);
  const shown = useMemo(() => (filter === 'all' ? entries : entries.filter(e => e.kind === filter)), [entries, filter]);
  const now = new Date();

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    try {
      const msg = await fn();
      if (msg) setToast(msg);
      useNotesStore.getState().reset(); // lists elsewhere must reload
    } catch (e) {
      setToast(e instanceof ConflictError ? 'This item changed elsewhere. List refreshed.' : friendlyError(e));
    } finally {
      setBusy(false);
      setConfirm(null);
      await load();
    }
  };

  const restore = (e: TrashEntry) => run(async () => {
    await trashService.restore(e);
    return `"${e.title}" restored`;
  });
  const removeForever = (e: TrashEntry) => run(async () => {
    await trashService.deleteForever(e);
    return `"${e.title}" deleted forever`;
  });
  const restoreAll = () => run(async () => {
    const {restored, failed} = await trashService.restoreAll(shown);
    return failed ? `Restored ${restored}, ${failed} could not be restored` : `Restored ${restored} item${restored === 1 ? '' : 's'}`;
  });
  const emptyTrash = () => run(async () => {
    await trashService.deleteMany(shown);
    return `${shown.length} item${shown.length === 1 ? '' : 's'} deleted forever`;
  });

  let body: React.ReactNode;
  if (!loaded) body = <ActivityIndicator style={styles.center} />;
  else if (error && !entries.length)
    body = (
      <View style={styles.center}>
        <MaterialDesignIcons name="alert-circle-outline" size={48} color={theme.colors.error} />
        <Text style={styles.msg}>{error}</Text>
        <Button mode="contained" onPress={load}>Retry</Button>
      </View>
    );
  else if (!shown.length)
    body = (
      <View style={styles.center}>
        <MaterialDesignIcons name="delete-empty-outline" size={64} color={theme.colors.outline} />
        <Text variant="titleMedium" style={styles.msg} testID="empty-title">Trash is empty</Text>
        <Text style={{color: theme.colors.onSurfaceVariant, textAlign: 'center'}}>Deleted items stay here for {retention} days before they are removed for good.</Text>
      </View>
    );
  else
    body = (
      <FlatList
        data={shown}
        keyExtractor={e => `${e.kind}-${e.id}`}
        refreshing={refreshing}
        onRefresh={load}
        contentContainerStyle={{paddingBottom: 48}}
        renderItem={({item: e}) => (
          <List.Item
            testID={`trash-${e.title}`}
            title={e.title}
            titleNumberOfLines={1}
            description={`${KIND_LABEL[e.kind]} · Deleted ${fmtDate(e.deletedAt)} · ${daysLeftLabel(e.deletedAt, now, retention)}`}
            left={p => <List.Icon {...p} icon={ICON[e.kind]} />}
            right={() => (
              <View style={styles.actions}>
                <IconButton icon="restore" accessibilityLabel={`Restore ${e.title}`} testID={`trash-restore-${e.title}`} disabled={busy} onPress={() => restore(e)} />
                <IconButton icon="delete-forever-outline" iconColor={theme.colors.error} accessibilityLabel={`Delete ${e.title} forever`} testID={`trash-delete-${e.title}`} disabled={busy} onPress={() => setConfirm({type: 'one', entry: e})} />
              </View>
            )}
          />
        )}
      />
    );

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title="Trash" />
        <Menu visible={menu} onDismiss={() => setMenu(false)} anchor={<Appbar.Action icon="dots-vertical" onPress={() => setMenu(true)} disabled={!shown.length} testID="trash-menu" accessibilityLabel="Trash actions" />}>
          <Menu.Item leadingIcon="restore" title={`Restore all (${shown.length})`} testID="trash-restore-all" onPress={() => { setMenu(false); restoreAll(); }} />
          <Menu.Item leadingIcon="delete-forever-outline" title={`Empty trash (${shown.length})`} testID="trash-empty" onPress={() => { setMenu(false); setConfirm({type: 'all'}); }} />
        </Menu>
      </Appbar.Header>
      <Text variant="bodySmall" style={[styles.info, {color: theme.colors.onSurfaceVariant}]} testID="trash-info">
        Items are deleted forever after {retention} days. Change this in Profile & settings.
      </Text>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {FILTERS.map(f => (
            <FilterChip key={f.key} selected={filter === f.key} onPress={() => setFilter(f.key)} testID={`trash-filter-${f.key}`}>
              {f.label}{f.key === 'all' ? ` ${entries.length}` : counts[f.key] ? ` ${counts[f.key]}` : ''}
            </FilterChip>
          ))}
        </ScrollView>
      </View>
      {body}

      <Portal>
        <Dialog visible={!!confirm} onDismiss={busy ? undefined : () => setConfirm(null)}>
          <Dialog.Title>{confirm?.type === 'one' ? 'Delete forever?' : `Empty ${filter === 'all' ? 'trash' : FILTERS.find(f => f.key === filter)?.label.toLowerCase()}?`}</Dialog.Title>
          <Dialog.Content>
            <Text>
              {confirm?.type === 'one'
                ? `"${confirm.entry.title}" will be permanently deleted. This cannot be undone.`
                : `${shown.length} item${shown.length === 1 ? '' : 's'} will be permanently deleted. This cannot be undone.`}
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirm(null)} disabled={busy}>Cancel</Button>
            <Button textColor={theme.colors.error} loading={busy} disabled={busy} testID="trash-confirm"
              onPress={() => (confirm?.type === 'one' ? removeForever(confirm.entry) : emptyTrash())}>
              Delete forever
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!toast} onDismiss={() => setToast('')} duration={5000} action={{label: 'OK', onPress: () => setToast('')}}>{toast}</Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  msg: {marginVertical: 12, textAlign: 'center'},
  info: {marginHorizontal: 20, marginBottom: 4},
  chips: {paddingHorizontal: 12, paddingVertical: 8},
  chip: {marginRight: 8},
  actions: {flexDirection: 'row', alignItems: 'center'},
});
