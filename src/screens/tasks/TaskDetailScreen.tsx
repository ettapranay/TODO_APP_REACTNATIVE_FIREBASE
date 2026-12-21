import React, {useCallback, useState} from 'react';
import {ActivityIndicator, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {Appbar, Button, Chip, Dialog, Divider, Menu, Portal, Snackbar, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {BlockedError, ConflictError} from '../../models/common';
import type {Task} from '../../models/task';
import {tasksService} from '../../services/tasks/tasksService';
import {nameOf} from '../../services/organization/organizationService';
import {useOrganization} from '../../hooks/useOrganization';
import {priorityColor, priorityLabel, statusLabel} from '../../theme/priority';
import {describeRecurrence} from '../../utils/recurrence';
import {formatDue, isOverdue} from '../../utils/taskViews';
import {friendlyError} from '../../utils/firebaseErrors';

type Props = NativeStackScreenProps<MainStackParamList, 'TaskDetail'>;
const fmtDateTime = (d: Date) => d.toLocaleString(undefined, {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'});

export function TaskDetailScreen({route, navigation}: Props) {
  const {taskId} = route.params;
  const theme = useTheme();
  const [task, setTask] = useState<Task | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [toast, setToast] = useState<{text: string; action?: {label: string; onPress: () => Promise<void>}} | null>(null);
  const org = useOrganization();

  const load = useCallback(async () => {
    setError('');
    try {
      const t = await tasksService.get(taskId);
      if (!t || t.isDeleted) setError('This task no longer exists.');
      setTask(t && !t.isDeleted ? t : null);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [taskId]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useOnRemoteChange(() => void load());

  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      setToast({text: e instanceof ConflictError ? 'This task changed elsewhere. Reloaded the latest version.' : friendlyError(e)});
    }
    await load();
  };

  if (loading) return <View style={[styles.center, {backgroundColor: theme.colors.background}]}><ActivityIndicator /></View>;
  if (error || !task) {
    return (
      <View style={[styles.center, {backgroundColor: theme.colors.background}]}>
        <Text style={{marginBottom: 12}}>{error || 'Task not found'}</Text>
        <Button mode="contained" onPress={() => { setLoading(true); load(); }}>Retry</Button>
        <Button onPress={() => navigation.goBack()}>Back</Button>
      </View>
    );
  }

  const now = new Date();
  const overdue = isOverdue(task.dueDate, task.isCompleted, now);
  const muted = theme.colors.onSurfaceVariant;
  const row = (icon: string, label: string, text: string, color?: string, id?: string) => (
    <View style={styles.row} testID={id}>
      <MaterialDesignIcons name={icon as never} size={22} color={color ?? muted} />
      <View style={styles.rowText}>
        <Text variant="labelMedium" style={{color: muted}}>{label}</Text>
        <Text variant="bodyLarge" style={color ? {color} : undefined}>{text}</Text>
      </View>
    </View>
  );

  const complete = async (force = false) => {
    try {
      const nextId = await tasksService.complete(task, {force});
      if (nextId) {
        const next = await tasksService.get(nextId);
        setToast({text: next?.dueDate ? `Done. Next: ${formatDue(next.dueDate, new Date())}` : 'Done. Next occurrence created.'});
      } else setToast({text: 'Task completed'});
    } catch (e) {
      if (e instanceof BlockedError) setToast({text: e.message, action: {label: 'Complete anyway', onPress: () => complete(true)}});
      else setToast({text: e instanceof ConflictError ? 'This task changed elsewhere. Reloaded the latest version.' : friendlyError(e)});
    }
    await load();
  };
  const reopen = () => run(async () => void (await tasksService.reopen(task)));

  const toggleSubtask = (id: string) =>
    run(async () => {
      const subtasks = await tasksService.toggleSubtask(task, id);
      setTask({...task, subtasks, version: task.version + 1});
    });

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} testID="detail-back" />
        <Appbar.Content title="" />
        <Appbar.Action icon="pencil-outline" onPress={() => navigation.navigate('TaskEditor', {taskId: task.id})} testID="detail-edit" accessibilityLabel="Edit" />
        <Menu visible={menu} onDismiss={() => setMenu(false)} anchor={<Appbar.Action icon="dots-vertical" onPress={() => setMenu(true)} testID="detail-more" accessibilityLabel="More actions" />}>
          <Menu.Item leadingIcon="content-copy" title="Duplicate" onPress={() => { setMenu(false); run(async () => { await tasksService.duplicate(task); setToast({text: 'Task duplicated'}); }); }} />
          <Menu.Item leadingIcon="delete-outline" title="Move to trash" testID="detail-trash" onPress={() => { setMenu(false); setConfirmTrash(true); }} />
        </Menu>
      </Appbar.Header>

      <ScrollView contentContainerStyle={{paddingHorizontal: 20, paddingBottom: 40}}>
        <Text variant="headlineSmall" style={[task.isCompleted && styles.done]} testID="detail-title">{task.title}</Text>
        <View style={styles.chips}>
          <Chip compact icon="flag" textStyle={{color: priorityColor(task.priority)}} style={styles.chip}>{priorityLabel(task.priority)}</Chip>
          <Chip compact style={styles.chip} testID="detail-status">{statusLabel(task.status)}</Chip>
          {overdue && <Chip compact icon="alert-circle-outline" style={styles.chip} textStyle={{color: theme.colors.error}}>Overdue</Chip>}
        </View>

        {task.isCompleted ? (
          <Button mode="outlined" icon="undo" onPress={reopen} style={styles.action} testID="detail-reopen">Reopen task</Button>
        ) : (
          <Button mode="contained" icon="check" onPress={() => complete()} style={styles.action} testID="detail-complete">Mark as done</Button>
        )}

        {!!task.description && (
          <>
            <Divider style={styles.divider} />
            <Text variant="bodyLarge" testID="detail-description">{task.description}</Text>
          </>
        )}
        <Divider style={styles.divider} />
        {task.dueDate ? row('calendar-end', 'Due', fmtDateTime(task.dueDate), overdue ? theme.colors.error : undefined, 'detail-due') : row('calendar-end', 'Due', 'No due date')}
        {task.startDate && row('calendar-start', 'Starts', task.startDate.toLocaleDateString(undefined, {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'}))}
        {task.reminderAt && row('bell-outline', 'Reminder', fmtDateTime(task.reminderAt), undefined, 'detail-reminder')}
        {task.recurrence && row('repeat', 'Repeats', describeRecurrence(task.recurrence), undefined, 'detail-repeat')}
        {task.completedAt && row('check-circle-outline', 'Completed', fmtDateTime(task.completedAt))}
        {task.projectId && row('view-column-outline', 'Project', nameOf(org.projects, task.projectId) ?? 'Unknown project', undefined, 'detail-project')}
        {task.dependsOn.length > 0 && row('link-variant', 'Blocked by', `${task.dependsOn.length} task(s)`, undefined, 'detail-depends')}

        {task.subtasks.length > 0 && (
          <>
            <Divider style={styles.divider} />
            <Text variant="titleSmall" style={{marginBottom: 6}} testID="detail-subtask-progress">Subtasks · {task.subtasks.filter(s => s.done).length}/{task.subtasks.length}</Text>
            {task.subtasks.map((s, i) => (
              <Pressable key={s.id} onPress={() => toggleSubtask(s.id)} style={styles.sub} testID={`detail-subtask-${i}`}>
                <MaterialDesignIcons name={s.done ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={s.done ? theme.colors.primary : muted} />
                <Text variant="bodyLarge" style={[{marginLeft: 12, flex: 1}, s.done && styles.done]}>{s.title}</Text>
              </Pressable>
            ))}
          </>
        )}
        <Divider style={styles.divider} />
        <Text variant="labelSmall" style={{color: muted}}>Created {fmtDateTime(task.createdAt)} · Updated {fmtDateTime(task.updatedAt)}</Text>
      </ScrollView>

      <Portal>
        <Dialog visible={confirmTrash} onDismiss={() => setConfirmTrash(false)}>
          <Dialog.Title>Move to trash?</Dialog.Title>
          <Dialog.Content><Text>You can restore it from the trash later.</Text></Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirmTrash(false)}>Cancel</Button>
            <Button testID="detail-confirm-trash" onPress={async () => {
              setConfirmTrash(false);
              try { await tasksService.moveToTrash(task); navigation.goBack(); } catch (e) { setToast({text: friendlyError(e)}); }
            }}>Move</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar
        visible={!!toast}
        onDismiss={() => setToast(null)}
        duration={6000}
        action={toast?.action ? {label: toast.action.label, onPress: () => void toast.action!.onPress()} : undefined}>
        {toast?.text ?? ''}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  chips: {flexDirection: 'row', flexWrap: 'wrap', marginTop: 10},
  chip: {marginRight: 8, marginBottom: 6},
  action: {marginTop: 12},
  divider: {marginVertical: 16},
  row: {flexDirection: 'row', alignItems: 'center', paddingVertical: 8},
  rowText: {marginLeft: 16, flex: 1},
  sub: {flexDirection: 'row', alignItems: 'center', minHeight: 44},
  done: {textDecorationLine: 'line-through', opacity: 0.6},
});
