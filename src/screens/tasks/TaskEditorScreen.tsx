import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, TextInput as RNTextInput, View} from 'react-native';
import {Appbar, Button, Dialog, Divider, HelperText, List, Portal, Snackbar, Text, TextInput, useTheme} from 'react-native-paper';
import {FilterChip} from '../../components/FilterChip';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useForm, Controller} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {ensureReminderPermission} from '../../reminders/scheduler';
import {ConflictError} from '../../models/common';
import type {Task, TaskInput} from '../../models/task';
import {tasksRepository} from '../../repositories';
import {tasksService} from '../../services/tasks/tasksService';
import {FieldRow, pickDateTime} from '../../components/DateTimeField';
import {RecurrenceDialog} from '../../components/RecurrenceDialog';
import {OrgPickerDialog} from '../../components/OrgDialogs';
import {useOrganization} from '../../hooks/useOrganization';
import {categoriesService, foldersService, nameOf} from '../../services/organization/organizationService';
import {projectsService} from '../../services/projects/projectsService';
import {useKeyboardHeight} from '../../hooks/useKeyboardHeight';
import {PRIORITIES} from '../../theme/priority';
import {computeReminder, inferReminderMode, REMINDER_MODES, type ReminderMode} from '../../utils/reminderPresets';
import {describeRecurrence} from '../../utils/recurrence';
import {combineDateTime, hasDueTime} from '../../utils/taskViews';
import {canAddDependency, MAX_DEPENDENCIES} from '../../utils/taskDeps';
import {friendlyError} from '../../utils/firebaseErrors';
import {newId} from '../../utils/id';
import {taskFormSchema, type TaskForm} from '../../utils/validation';

type Props = NativeStackScreenProps<MainStackParamList, 'TaskEditor'>;

const dateText = (d: Date) => d.toLocaleDateString(undefined, {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'});
const timeText = (d: Date) => d.toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'});
const dateTimeText = (d: Date) => `${dateText(d)}, ${timeText(d)}`;

export function TaskEditorScreen({route, navigation}: Props) {
  const taskId = route.params?.taskId;
  const theme = useTheme();
  const [task, setTask] = useState<Task | null>(null);
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [t, others] = await Promise.all([taskId ? tasksService.get(taskId) : Promise.resolve(null), tasksRepository.listEverything()]);
      if (taskId && !t) setError('This task no longer exists.');
      setTask(t);
      setAllTasks(others);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [taskId]);
  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <View style={[styles.center, {backgroundColor: theme.colors.background}]}><ActivityIndicator /></View>;
  if (error || (taskId && !task)) {
    return (
      <View style={[styles.center, {backgroundColor: theme.colors.background}]}>
        <Text style={{marginBottom: 12}}>{error || 'Task not found'}</Text>
        <Button mode="contained" onPress={taskId ? load : () => navigation.goBack()}>{taskId ? 'Retry' : 'Close'}</Button>
        <Button onPress={() => navigation.goBack()}>Back</Button>
      </View>
    );
  }
  return <Form initial={task} allTasks={allTasks} presetDue={route.params?.dueDate} navigation={navigation} />;
}

function Form({initial, allTasks, presetDue, navigation}: {initial: Task | null; allTasks: Task[]; presetDue?: number; navigation: Props['navigation']}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const editing = !!initial;

  const defaults = useMemo<TaskForm>(
    () => ({
      title: initial?.title ?? '',
      description: initial?.description ?? '',
      priority: initial?.priority ?? 'medium',
      status: initial?.status ?? 'pending',
      startDate: initial?.startDate ?? null,
      dueDate: initial?.dueDate ?? (presetDue ? combineDateTime(new Date(presetDue), null) : null),
      reminderAt: initial?.reminderAt ?? null,
      recurrence: initial?.recurrence ?? null,
      folderId: initial?.folderId ?? null,
      categoryId: initial?.categoryId ?? null,
      projectId: initial?.projectId ?? null,
      subtasks: initial?.subtasks ?? [],
      dependsOn: initial?.dependsOn ?? [],
      boardColumn: initial?.boardColumn ?? 'todo',
    }),
    [initial, presetDue],
  );
  const {control, handleSubmit, watch, setValue, formState: {errors, isDirty, isSubmitting}} = useForm<TaskForm>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: defaults,
  });
  const v = watch();

  // Reminder: a preset follows the due date; 'custom' keeps an absolute time.
  const [reminderMode, setReminderMode] = useState<ReminderMode>(() => inferReminderMode(defaults.reminderAt, defaults.dueDate));
  const [customReminder, setCustomReminder] = useState<Date | null>(defaults.reminderAt);
  useEffect(() => {
    const next = computeReminder(reminderMode, v.dueDate, customReminder);
    if ((next?.getTime() ?? null) !== (v.reminderAt?.getTime() ?? null)) setValue('reminderAt', next, {shouldDirty: true, shouldValidate: !!next});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminderMode, v.dueDate, customReminder]);

  const [dlg, setDlg] = useState<'repeat' | 'reminder' | 'discard' | 'folder' | 'category' | 'project' | 'depends' | null>(null);
  const byId = useMemo(() => new Map(allTasks.map(t => [t.id, t])), [allTasks]);
  const org = useOrganization();
  const [newSub, setNewSub] = useState('');
  const [banner, setBanner] = useState('');
  const [saving, setSaving] = useState(false);
  const [allowLeave, setAllowLeave] = useState(false);

  useEffect(() => {
    return navigation.addListener('beforeRemove', e => {
      if (allowLeave || !isDirty) return;
      e.preventDefault();
      setDlg('discard');
    });
  }, [navigation, allowLeave, isDirty]);

  const leave = () => {
    setAllowLeave(true);
    setTimeout(() => navigation.goBack(), 0);
  };

  const setDue = (d: Date | null) => setValue('dueDate', d, {shouldDirty: true, shouldValidate: true});
  const pickDueDate = () => pickDateTime('date', v.dueDate ?? new Date(), day => setDue(combineDateTime(day, v.dueDate && hasDueTime(v.dueDate) ? v.dueDate : null)));
  const pickDueTime = () => {
    const base = v.dueDate ?? new Date();
    pickDateTime('time', hasDueTime(base) ? base : new Date(base.getFullYear(), base.getMonth(), base.getDate(), 9, 0), t => setDue(combineDateTime(base, t)));
  };
  const pickStart = () =>
    pickDateTime('date', v.startDate ?? new Date(), d => setValue('startDate', new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0), {shouldDirty: true, shouldValidate: true}));
  const pickCustomReminder = () =>
    pickDateTime('date', customReminder ?? v.dueDate ?? new Date(), day =>
      pickDateTime('time', customReminder ?? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0), t => {
        setCustomReminder(combineDateTime(day, t));
        setReminderMode('custom');
      }),
    );

  const toggleDependency = (depId: string) => {
    const has = v.dependsOn.includes(depId);
    if (has) return setValue('dependsOn', v.dependsOn.filter(id => id !== depId), {shouldDirty: true, shouldValidate: true});
    if (v.dependsOn.length >= MAX_DEPENDENCIES) return setBanner(`A task can depend on at most ${MAX_DEPENDENCIES} other tasks.`);
    if (!canAddDependency(initial?.id ?? null, depId, byId)) return setBanner('That task cannot be added (it already depends on this one).');
    setValue('dependsOn', [...v.dependsOn, depId], {shouldDirty: true, shouldValidate: true});
  };

  const addSub = () => {
    const t = newSub.trim();
    if (!t) return;
    if (v.subtasks.length >= 100) return setBanner('A task can have at most 100 subtasks.');
    setValue('subtasks', [...v.subtasks, {id: newId(), title: t, done: false}], {shouldDirty: true, shouldValidate: true});
    setNewSub('');
  };

  const save = handleSubmit(async f => {
    setSaving(true);
    try {
      const input: TaskInput = {
        title: f.title.trim(),
        description: f.description,
        priority: f.priority,
        status: f.status,
        startDate: f.startDate,
        dueDate: f.dueDate,
        reminderAt: f.reminderAt,
        recurrence: f.recurrence ? {...f.recurrence, until: f.recurrence.until ?? undefined} : null,
        folderId: f.folderId,
        categoryId: f.categoryId,
        projectId: f.projectId,
        subtasks: f.subtasks.map(s => ({...s, title: s.title.trim()})),
        dependsOn: f.dependsOn,
        boardColumn: f.boardColumn,
      };
      if (initial) await tasksService.update(initial, input);
      else await tasksService.create(input);
      // First reminder ever: ask for the notification permission now, when the reason is obvious (a denial never blocks saving).
      if (f.reminderAt) await ensureReminderPermission().catch(() => {});
      leave();
    } catch (e) {
      setBanner(e instanceof ConflictError ? 'This task was changed elsewhere. Go back and reopen it to see the latest version.' : friendlyError(e));
    } finally {
      setSaving(false);
    }
  });

  const reminderLabel = REMINDER_MODES.find(m => m.key === reminderMode)?.label ?? '';
  const reminderText = v.reminderAt ? (reminderMode === 'custom' ? dateTimeText(v.reminderAt) : `${reminderLabel} · ${dateTimeText(v.reminderAt)}`) : undefined;
  const subtaskDone = v.subtasks.filter(s => s.done).length;

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header statusBarHeight={insets.top}>
        <Appbar.Action icon="close" onPress={() => navigation.goBack()} testID="task-close" accessibilityLabel="Close" />
        <Appbar.Content title={editing ? 'Edit task' : 'New task'} />
        <Button mode="contained" onPress={() => save()} loading={saving || isSubmitting} disabled={saving || isSubmitting} testID="task-save" style={{marginRight: 8}}>Save</Button>
      </Appbar.Header>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingHorizontal: 16, paddingBottom: (keyboard || insets.bottom) + 24}} style={styles.flex}>
        <Controller
          control={control}
          name="title"
          render={({field: {onChange, onBlur, value}}) => (
            <TextInput disableFullscreenUI mode="outlined" label="Title" value={value} onChangeText={onChange} onBlur={onBlur} error={!!errors.title} maxLength={300} autoFocus={!editing} testID="task-title" style={{marginTop: 8}} />
          )}
        />
        <HelperText type="error" visible={!!errors.title}>{errors.title?.message ?? ' '}</HelperText>
        <Controller
          control={control}
          name="description"
          render={({field: {onChange, onBlur, value}}) => (
            <TextInput disableFullscreenUI mode="outlined" label="Description" value={value} onChangeText={onChange} onBlur={onBlur} multiline numberOfLines={3} testID="task-description" />
          )}
        />

        <Text variant="titleSmall" style={styles.section}>Priority</Text>
        {/* Chips wrap onto a second line instead of truncating their labels when the system font is large. */}
        <View style={styles.chipWrap} accessibilityRole="radiogroup">
          {PRIORITIES.map(p => (
            <FilterChip key={p.key} selected={v.priority === p.key} onPress={() => setValue('priority', p.key as TaskForm['priority'], {shouldDirty: true})} testID={`priority-${p.key}`}>
              {p.label}
            </FilterChip>
          ))}
        </View>

        {editing && (
          <>
            <Text variant="titleSmall" style={styles.section}>Status</Text>
            <View style={styles.chipWrap} accessibilityRole="radiogroup">
              {[
                {value: 'pending', label: 'Pending'},
                {value: 'in_progress', label: 'In progress'},
                {value: 'cancelled', label: 'Cancelled'},
                ...(initial?.status === 'completed' ? [{value: 'completed', label: 'Done'}] : []),
              ].map(s => (
                <FilterChip key={s.value} selected={v.status === s.value} onPress={() => setValue('status', s.value as TaskForm['status'], {shouldDirty: true})} testID={`status-${s.value}`}>
                  {s.label}
                </FilterChip>
              ))}
            </View>
          </>
        )}

        <Divider style={styles.divider} />
        <FieldRow icon="calendar-start" label="Start date" valueText={v.startDate ? dateText(v.startDate) : undefined} onPress={pickStart} onClear={() => setValue('startDate', null, {shouldDirty: true, shouldValidate: true})} testID="task-start" />
        <FieldRow icon="calendar-end" label="Due date" valueText={v.dueDate ? dateText(v.dueDate) : undefined} error={errors.dueDate?.message} onPress={pickDueDate}
          onClear={() => { setDue(null); }} testID="task-due-date" />
        <FieldRow icon="clock-outline" label="Due time" placeholder={v.dueDate ? 'No time (all day)' : 'Set a due date first'} valueText={v.dueDate && hasDueTime(v.dueDate) ? timeText(v.dueDate) : undefined}
          onPress={v.dueDate ? pickDueTime : pickDueDate} onClear={() => v.dueDate && setDue(combineDateTime(v.dueDate, null))} testID="task-due-time" />
        <FieldRow icon="bell-outline" label="Reminder" valueText={reminderText} error={errors.reminderAt?.message} onPress={() => setDlg('reminder')}
          onClear={() => setReminderMode('none')} testID="task-reminder" />
        <FieldRow icon="repeat" label="Repeat" valueText={v.recurrence ? describeRecurrence(v.recurrence) : undefined} placeholder="Does not repeat" error={errors.recurrence?.message as string | undefined}
          onPress={() => setDlg('repeat')} onClear={() => setValue('recurrence', null, {shouldDirty: true, shouldValidate: true})} testID="task-repeat" />

        <FieldRow icon="folder-outline" label="Folder" valueText={nameOf(org.folders, v.folderId) ?? undefined} placeholder="No folder" onPress={() => setDlg('folder')}
          onClear={() => setValue('folderId', null, {shouldDirty: true})} testID="task-folder" />
        <FieldRow icon="shape-outline" label="Category" valueText={nameOf(org.categories, v.categoryId) ?? undefined} placeholder="No category" onPress={() => setDlg('category')}
          onClear={() => setValue('categoryId', null, {shouldDirty: true})} testID="task-category" />
        <FieldRow icon="view-column-outline" label="Project" valueText={nameOf(org.projects, v.projectId) ?? undefined} placeholder="No project" onPress={() => setDlg('project')}
          onClear={() => setValue('projectId', null, {shouldDirty: true})} testID="task-project" />
        <FieldRow icon="link-variant" label="Blocked by"
          valueText={v.dependsOn.length ? `${v.dependsOn.length} task(s)` : undefined} placeholder="No dependencies" onPress={() => setDlg('depends')}
          onClear={v.dependsOn.length ? () => setValue('dependsOn', [], {shouldDirty: true, shouldValidate: true}) : undefined} testID="task-depends" />

        <Divider style={styles.divider} />
        <Text variant="titleSmall" style={styles.section}>Subtasks{v.subtasks.length ? ` · ${subtaskDone}/${v.subtasks.length}` : ''}</Text>
        {v.subtasks.map((s, i) => (
          <View key={s.id} style={styles.subRow} testID={`subtask-${i}`}>
            <Pressable onPress={() => setValue('subtasks', v.subtasks.map(x => (x.id === s.id ? {...x, done: !x.done} : x)), {shouldDirty: true})} hitSlop={8} testID={`subtask-check-${i}`}>
              <MaterialDesignIcons name={s.done ? 'checkbox-marked' : 'checkbox-blank-outline'} size={24} color={s.done ? theme.colors.primary : theme.colors.onSurfaceVariant} />
            </Pressable>
            <RNTextInput
              value={s.title}
              onChangeText={t => setValue('subtasks', v.subtasks.map(x => (x.id === s.id ? {...x, title: t} : x)), {shouldDirty: true})}
              style={[styles.subInput, {color: theme.colors.onSurface}, s.done && styles.subDone]}
              maxLength={300}
              testID={`subtask-text-${i}`}
            />
            <Pressable onPress={() => setValue('subtasks', v.subtasks.filter(x => x.id !== s.id), {shouldDirty: true, shouldValidate: true})} hitSlop={8} testID={`subtask-delete-${i}`} accessibilityLabel="Delete subtask">
              <MaterialDesignIcons name="close" size={22} color={theme.colors.onSurfaceVariant} />
            </Pressable>
          </View>
        ))}
        <View style={styles.subRow}>
          <MaterialDesignIcons name="plus" size={24} color={theme.colors.onSurfaceVariant} />
          <RNTextInput value={newSub} onChangeText={setNewSub} onSubmitEditing={addSub} blurOnSubmit={false} returnKeyType="next" placeholder="Add subtask" placeholderTextColor={theme.colors.outline}
            style={[styles.subInput, {color: theme.colors.onSurface}]} maxLength={300} testID="subtask-add-input" />
          <Pressable onPress={addSub} hitSlop={8} disabled={!newSub.trim()} testID="subtask-add-button">
            <MaterialDesignIcons name="check" size={24} color={newSub.trim() ? theme.colors.primary : theme.colors.outline} />
          </Pressable>
        </View>
      </ScrollView>

      <OrgPickerDialog visible={dlg === 'folder'} title="Folder" noneLabel="No folder" items={org.folders} value={v.folderId} onDismiss={() => setDlg(null)}
        onPick={id => setValue('folderId', id, {shouldDirty: true})}
        onCreate={async (name, c) => { const id = await foldersService.create({name, color: c}); await org.reload(); return id; }} />
      <OrgPickerDialog visible={dlg === 'category'} title="Category" noneLabel="No category" items={org.categories} value={v.categoryId} onDismiss={() => setDlg(null)}
        onPick={id => setValue('categoryId', id, {shouldDirty: true})}
        onCreate={async (name, c) => { const id = await categoriesService.create({name, color: c}); await org.reload(); return id; }} />
      <OrgPickerDialog visible={dlg === 'project'} title="Project" noneLabel="No project" items={org.projects} value={v.projectId} onDismiss={() => setDlg(null)}
        onPick={id => setValue('projectId', id, {shouldDirty: true})}
        onCreate={async (name, c) => { const id = await projectsService.create({name, color: c}); await org.reload(); return id; }} />
      <RecurrenceDialog visible={dlg === 'repeat'} value={v.recurrence ? {...v.recurrence, until: v.recurrence.until ?? null} : null} onDismiss={() => setDlg(null)}
        onSave={r => setValue('recurrence', r, {shouldDirty: true, shouldValidate: true})} />

      <Portal>
        <Dialog visible={dlg === 'reminder'} onDismiss={() => setDlg(null)}>
          <Dialog.Title>Reminder</Dialog.Title>
          <Dialog.Content style={{paddingHorizontal: 0}}>
            {REMINDER_MODES.map(m => (
              <List.Item
                key={m.key}
                title={m.label}
                testID={`reminder-${m.key}`}
                disabled={m.key !== 'none' && m.key !== 'custom' && !v.dueDate}
                description={m.key !== 'none' && m.key !== 'custom' && !v.dueDate ? 'Set a due date first' : undefined}
                onPress={() => {
                  setDlg(null);
                  if (m.key === 'custom') pickCustomReminder();
                  else setReminderMode(m.key);
                }}
                right={p => (reminderMode === m.key ? <List.Icon {...p} icon="check" color={theme.colors.primary} /> : null)}
              />
            ))}
          </Dialog.Content>
        </Dialog>
        <Dialog visible={dlg === 'depends'} onDismiss={() => setDlg(null)} style={{maxHeight: '80%'}}>
          <Dialog.Title>Blocked by</Dialog.Title>
          <Dialog.ScrollArea style={{paddingHorizontal: 0}}>
            <FlatList
              data={allTasks.filter(t => t.id !== initial?.id && !t.isDeleted)}
              keyExtractor={t => t.id}
              renderItem={({item}) => (
                <Pressable style={styles.subRow} onPress={() => toggleDependency(item.id)} testID={`task-depends-${item.id}`}>
                  <MaterialDesignIcons
                    name={v.dependsOn.includes(item.id) ? 'checkbox-marked' : 'checkbox-blank-outline'}
                    size={24}
                    color={v.dependsOn.includes(item.id) ? theme.colors.primary : theme.colors.onSurfaceVariant}
                  />
                  <Text style={{marginLeft: 12, flex: 1}} numberOfLines={1}>{item.title || 'Untitled task'}</Text>
                </Pressable>
              )}
              ListEmptyComponent={<Text style={{padding: 16}}>No other tasks yet.</Text>}
            />
          </Dialog.ScrollArea>
          <Dialog.Actions><Button onPress={() => setDlg(null)} testID="task-depends-done">Done</Button></Dialog.Actions>
        </Dialog>
        <Dialog visible={dlg === 'discard'} onDismiss={() => setDlg(null)}>
          <Dialog.Title>Discard changes?</Dialog.Title>
          <Dialog.Content><Text>Your edits to this task have not been saved.</Text></Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDlg(null)}>Keep editing</Button>
            <Button onPress={() => { setDlg(null); leave(); }} testID="task-discard">Discard</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!banner} onDismiss={() => setBanner('')} duration={6000} action={{label: 'OK', onPress: () => setBanner('')}}>{banner}</Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  section: {marginTop: 16, marginBottom: 8},
  chipWrap: {flexDirection: 'row', flexWrap: 'wrap', rowGap: 8},
  divider: {marginVertical: 12},
  subRow: {flexDirection: 'row', alignItems: 'center', minHeight: 44},
  subInput: {flex: 1, fontSize: 16, marginHorizontal: 12, paddingVertical: 6},
  subDone: {textDecorationLine: 'line-through', opacity: 0.55},
});
