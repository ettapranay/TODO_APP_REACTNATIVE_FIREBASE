import React, {useCallback, useState} from 'react';
import {ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View} from 'react-native';
import {Appbar, Button, Dialog, Portal, Snackbar, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {ConflictError} from '../../models/common';
import type {Note} from '../../models/note';
import type {Task} from '../../models/task';
import type {Category, Checklist, Folder} from '../../models/organization';
import type {Project} from '../../models/project';
import {NoteCard} from '../../components/NoteCard';
import {TaskCard} from '../../components/TaskCard';
import {ChecklistCard} from '../../components/ChecklistCard';
import {OrgFormDialog} from '../../components/OrgDialogs';
import {categoriesService, foldersService} from '../../services/organization/organizationService';
import {projectsService} from '../../services/projects/projectsService';
import {tasksService} from '../../services/tasks/tasksService';
import {friendlyError} from '../../utils/firebaseErrors';

type Props = NativeStackScreenProps<MainStackParamList, 'CollectionDetail'>;

/** Everything that belongs to one folder (notes, tasks, checklists), one category (notes, tasks) or one project (tasks only). */
export function CollectionDetailScreen({route, navigation}: Props) {
  const {kind, id} = route.params;
  const theme = useTheme();
  const isFolder = kind === 'folder';
  const isProject = kind === 'project';
  const [item, setItem] = useState<Folder | Category | Project | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [lists, setLists] = useState<Checklist[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [rename, setRename] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      const svc = isProject ? projectsService : isFolder ? foldersService : categoriesService;
      const found = await svc.get(id);
      if (!found || found.isDeleted) {
        setItem(null);
        setError(`This ${kind} no longer exists.`);
        return;
      }
      setItem(found);
      if (isProject) {
        setNotes([]);
        setTasks(await projectsService.tasks(id));
        setLists([]);
        return;
      }
      const [n, t, c] = await Promise.all([
        (svc as typeof foldersService).notes(id),
        (svc as typeof foldersService).tasks(id),
        isFolder ? foldersService.checklists(id) : Promise.resolve({items: [] as Checklist[]}),
      ]);
      setNotes(n.items);
      setTasks(t.items);
      setLists(c.items);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoaded(true);
      setRefreshing(false);
    }
  }, [id, isFolder, isProject, kind]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useOnRemoteChange(() => void load());

  const now = new Date();
  const section = (title: string, count: number, children: React.ReactNode) =>
    count > 0 ? (
      <View>
        <Text variant="labelLarge" style={[styles.section, {color: theme.colors.primary}]} testID={`section-${title}`}>{title} · {count}</Text>
        {children}
      </View>
    ) : null;
  const total = notes.length + tasks.length + lists.length;

  const doRename = async (name: string, color: string) => {
    if (!item) return;
    if (isProject) await projectsService.update(item, {name, color});
    else if (isFolder) await foldersService.update(item, {name, color});
    else await categoriesService.update(item, {name, color});
    await load();
  };
  const doDelete = async () => {
    if (!item) return;
    setBusy(true);
    try {
      if (isProject) await projectsService.remove(item as Project);
      else if (isFolder) await foldersService.remove(item as Folder);
      else await categoriesService.remove(item as Category);
      navigation.goBack();
    } catch (e) {
      setToast(e instanceof ConflictError ? e.message : friendlyError(e));
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title={item?.name ?? (isProject ? 'Project' : isFolder ? 'Folder' : 'Category')} testID="collection-title" />
        {isFolder && item && <Appbar.Action icon="magnify" onPress={() => navigation.navigate('Search', {folderId: item.id})} testID="search-in-folder" accessibilityLabel="Search in this folder" />}
        {item && <Appbar.Action icon="pencil-outline" onPress={() => setRename(true)} testID="collection-rename" accessibilityLabel="Rename" />}
        {item && <Appbar.Action icon="delete-outline" onPress={() => setConfirm(true)} testID="collection-delete" accessibilityLabel="Delete" />}
      </Appbar.Header>
      {!loaded ? (
        <ActivityIndicator style={styles.center} />
      ) : error && !item ? (
        <View style={styles.center}>
          <MaterialDesignIcons name="alert-circle-outline" size={48} color={theme.colors.error} />
          <Text style={styles.msg}>{error}</Text>
          <Button mode="contained" onPress={load}>Retry</Button>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{paddingBottom: 48}} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}>
          {total === 0 && (
            <View style={styles.center}>
              <MaterialDesignIcons name="folder-open-outline" size={64} color={theme.colors.outline} />
              <Text variant="titleMedium" style={styles.msg} testID="empty-title">Nothing here yet</Text>
              <Text style={{color: theme.colors.onSurfaceVariant, textAlign: 'center'}}>
                {isProject ? 'Set this project on a task to add it here.' : `Use "Move to ${kind}" in a note, task or checklist to add it here.`}
              </Text>
            </View>
          )}
          {section('Notes', notes.length, notes.map(n => <NoteCard key={n.id} note={n} onPress={x => navigation.navigate('NoteEditor', {noteId: x.id})} />))}
          {section('Tasks', tasks.length, tasks.map(t => (
            <TaskCard key={t.id} task={t} now={now} onPress={x => navigation.navigate('TaskDetail', {taskId: x.id})}
              onToggle={async x => { try { if (x.isCompleted) await tasksService.reopen(x); else await tasksService.complete(x); } catch (e) { setToast(friendlyError(e)); } await load(); }} />
          )))}
          {section('Checklists', lists.length, lists.map(c => <ChecklistCard key={c.id} checklist={c} onPress={x => navigation.navigate('ChecklistEditor', {checklistId: x.id})} />))}
        </ScrollView>
      )}

      <OrgFormDialog visible={rename} title={`Edit ${kind}`} initial={item} onDismiss={() => setRename(false)} onSubmit={doRename} />
      <Portal>
        <Dialog visible={confirm} onDismiss={busy ? undefined : () => setConfirm(false)}>
          <Dialog.Title>Delete "{item?.name}"?</Dialog.Title>
          <Dialog.Content><Text>{total} item{total === 1 ? '' : 's'} will be kept and simply no longer belong to this {kind}.</Text></Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirm(false)} disabled={busy}>Cancel</Button>
            <Button textColor={theme.colors.error} onPress={doDelete} loading={busy} disabled={busy} testID="collection-confirm-delete">Delete {kind}</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!toast} onDismiss={() => setToast('')} duration={6000}>{toast}</Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {alignItems: 'center', justifyContent: 'center', padding: 24, flexGrow: 1},
  msg: {marginVertical: 12, textAlign: 'center'},
  section: {marginHorizontal: 20, marginTop: 14, marginBottom: 8},
});
