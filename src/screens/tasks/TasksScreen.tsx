import React, {useCallback, useMemo, useState} from 'react';
import {ActivityIndicator, RefreshControl, ScrollView, SectionList, StyleSheet, View} from 'react-native';
import {Appbar, Button, Chip, FAB, Snackbar, Text, useTheme} from 'react-native-paper';
import {FilterChip} from '../../components/FilterChip';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {BlockedError, ConflictError} from '../../models/common';
import type {Task} from '../../models/task';
import {TaskCard} from '../../components/TaskCard';
import {useTaskList} from '../../hooks/useTaskList';
import {tasksService} from '../../services/tasks/tasksService';
import {friendlyError} from '../../utils/firebaseErrors';
import {BUCKET_ORDER, BUCKET_TITLES, TASK_VIEWS, bucketOf, formatDue, type TaskView} from '../../utils/taskViews';

type Props = NativeStackScreenProps<MainStackParamList, 'Tasks'>;

const EMPTY: Record<TaskView, {icon: string; title: string; hint: string}> = {
  all: {icon: 'check-circle-outline', title: 'No open tasks', hint: 'Tap + to add a task.'},
  today: {icon: 'calendar-today', title: 'Nothing due today', hint: 'Tasks due today show up here.'},
  upcoming: {icon: 'calendar-arrow-right', title: 'Nothing upcoming', hint: 'Tasks due tomorrow or later show up here.'},
  overdue: {icon: 'calendar-check-outline', title: 'Nothing overdue', hint: 'You are all caught up.'},
  important: {icon: 'flag-outline', title: 'No important tasks', hint: 'High and urgent priority tasks show up here.'},
  blocked: {icon: 'link-variant', title: 'No blocked tasks', hint: 'Tasks waiting on another task show up here.'},
  completed: {icon: 'check-all', title: 'No completed tasks yet', hint: 'Completed tasks show up here.'},
};

export function TasksScreen({navigation, route}: Props) {
  const theme = useTheme();
  const [view, setView] = useState<TaskView>(route.params?.view ?? 'all');
  const {items, loaded, refreshing, loadingMore, error, now, refresh, loadMore} = useTaskList(view);
  const [toast, setToast] = useState<{text: string; action?: {label: string; onPress: () => Promise<void>}} | null>(null);

  useFocusEffect(useCallback(() => void refresh(), [refresh]));
  useOnRemoteChange(() => void refresh());

  const guard = async (fn: () => Promise<unknown>, after?: {text: string; action?: {label: string; onPress: () => Promise<void>}}) => {
    try {
      await fn();
      if (after) setToast(after);
    } catch (e) {
      setToast({text: e instanceof ConflictError ? 'This task changed elsewhere. List refreshed.' : friendlyError(e)});
    }
    await refresh();
  };

  const complete = async (t: Task, force = false) => {
    try {
      const nextId = await tasksService.complete(t, {force});
      if (nextId) {
        const next = await tasksService.get(nextId);
        setToast({text: next?.dueDate ? `Done. Next: ${formatDue(next.dueDate, new Date())}` : 'Done. Next occurrence created.'});
      } else {
        setToast({text: 'Task completed', action: {label: 'Undo', onPress: async () => void (await tasksService.reopen({...t, version: t.version + 1}))}});
      }
    } catch (e) {
      if (e instanceof BlockedError) {
        setToast({text: e.message, action: {label: 'Complete anyway', onPress: () => complete(t, true)}});
      } else {
        setToast({text: e instanceof ConflictError ? 'This task changed elsewhere. List refreshed.' : friendlyError(e)});
      }
    }
    await refresh();
  };

  const toggle = (t: Task) => {
    if (t.isCompleted) return guard(() => tasksService.reopen(t), {text: 'Task reopened'});
    return complete(t);
  };

  const sections = useMemo(() => {
    if (view !== 'all') return [{title: '', data: items}];
    const groups = new Map<string, Task[]>();
    for (const t of items) {
      const key = bucketOf(t.dueDate, now);
      groups.set(key, [...(groups.get(key) ?? []), t]);
    }
    return BUCKET_ORDER.filter(b => groups.has(b)).map(b => ({title: BUCKET_TITLES[b], data: groups.get(b)!}));
  }, [items, view, now]);

  let body: React.ReactNode;
  if (!loaded) body = <ActivityIndicator style={styles.center} />;
  else if (error && !items.length)
    body = (
      <View style={styles.center}>
        <MaterialDesignIcons name="alert-circle-outline" size={48} color={theme.colors.error} />
        <Text style={styles.msg}>{error}</Text>
        <Button mode="contained" onPress={refresh}>Retry</Button>
      </View>
    );
  else if (!items.length)
    body = (
      <View style={styles.center}>
        <MaterialDesignIcons name={EMPTY[view].icon as never} size={64} color={theme.colors.outline} />
        <Text variant="titleMedium" style={styles.msg} testID="empty-title">{EMPTY[view].title}</Text>
        <Text style={{color: theme.colors.onSurfaceVariant, marginBottom: 16, textAlign: 'center'}}>{EMPTY[view].hint}</Text>
        {view !== 'completed' && <Button mode="contained" onPress={() => navigation.navigate('TaskEditor')} testID="empty-create">Create task</Button>}
      </View>
    );
  else
    body = (
      <SectionList
        sections={sections}
        keyExtractor={t => t.id}
        renderItem={({item}) => <TaskCard task={item} now={now} onPress={t => navigation.navigate('TaskDetail', {taskId: t.id})} onToggle={toggle} />}
        renderSectionHeader={({section}) =>
          section.title ? <Text variant="labelLarge" style={[styles.section, {color: section.title === 'Overdue' ? theme.colors.error : theme.colors.primary}]}>{section.title}</Text> : null
        }
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{paddingTop: 4, paddingBottom: 96}}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={loadingMore ? <ActivityIndicator style={{margin: 16}} /> : undefined}
      />
    );

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title="Tasks" />
        <Appbar.Action icon="view-column-outline" onPress={() => navigation.navigate('Board')} testID="open-board" accessibilityLabel="Board" />
        <Appbar.Action icon="calendar-month-outline" onPress={() => navigation.navigate('Calendar')} testID="open-calendar" accessibilityLabel="Calendar" />
      </Appbar.Header>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {TASK_VIEWS.map(v => (
            <FilterChip key={v.key} selected={view === v.key} onPress={() => setView(v.key)} testID={`view-${v.key}`}>
              {v.label}
            </FilterChip>
          ))}
        </ScrollView>
      </View>
      {body}
      <FAB icon="plus" style={styles.fab} onPress={() => navigation.navigate('TaskEditor')} testID="fab-new-task" />
      <Snackbar
        visible={!!toast}
        onDismiss={() => setToast(null)}
        duration={6000}
        action={toast?.action ? {label: toast.action.label, onPress: () => guard(toast.action!.onPress)} : undefined}>
        {toast?.text ?? ''}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  msg: {marginVertical: 12, textAlign: 'center'},
  chips: {paddingHorizontal: 12, paddingVertical: 8},
  chip: {marginRight: 8},
  section: {marginHorizontal: 20, marginTop: 12, marginBottom: 6},
  fab: {position: 'absolute', right: 16, bottom: 24},
});
