import React, {useCallback, useMemo, useState} from 'react';
import {ActivityIndicator, Pressable, ScrollView, StyleSheet, useWindowDimensions, View} from 'react-native';
import {Appbar, Button, FAB, Text, useTheme} from 'react-native-paper';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import type {Task} from '../../models/task';
import {TaskCard} from '../../components/TaskCard';
import {tasksService} from '../../services/tasks/tasksService';
import {priorityColor} from '../../theme/priority';
import {friendlyError} from '../../utils/firebaseErrors';
import {isSameDay, startOfDay} from '../../utils/taskViews';

type Props = NativeStackScreenProps<MainStackParamList, 'Calendar'>;
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Cells of a month grid (Sunday first): leading blanks, the days, trailing blanks. */
export function monthCells(month: Date): (Date | null)[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = Array.from({length: first.getDay()}, () => null);
  for (let d = 1; d <= days; d++) cells.push(new Date(month.getFullYear(), month.getMonth(), d));
  while (cells.length % 7) cells.push(null);
  return cells;
}

export function CalendarScreen({navigation}: Props) {
  const theme = useTheme();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selected, setSelected] = useState(() => startOfDay(new Date()));
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const now = new Date();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setTasks((await tasksService.listMonth(month)).items);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [month]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useOnRemoteChange(() => void load());

  const byDay = useMemo(() => {
    const m = new Map<number, Task[]>();
    for (const t of tasks) {
      if (!t.dueDate) continue;
      const k = startOfDay(t.dueDate).getTime();
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    return m;
  }, [tasks]);

  const cells = useMemo(() => monthCells(month), [month]);
  // Whole-pixel cell width: percentage widths (14.2857%) round up and push the 7th column onto a new row.
  const {width: screenWidth} = useWindowDimensions();
  const cellStyle = {width: Math.floor((screenWidth - 16) / 7)};
  const dayTasks = byDay.get(selected.getTime()) ?? [];
  const title = month.toLocaleDateString(undefined, {month: 'long', year: 'numeric'});
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title="Calendar" />
        <Appbar.Action icon="calendar-today" onPress={() => { const t = new Date(); setMonth(new Date(t.getFullYear(), t.getMonth(), 1)); setSelected(startOfDay(t)); }} testID="cal-today" accessibilityLabel="Go to today" />
      </Appbar.Header>
      <View style={styles.monthRow}>
        <Appbar.Action icon="chevron-left" onPress={() => shift(-1)} testID="cal-prev" accessibilityLabel="Previous month" />
        <Text variant="titleMedium" testID="cal-title">{title}</Text>
        <Appbar.Action icon="chevron-right" onPress={() => shift(1)} testID="cal-next" accessibilityLabel="Next month" />
      </View>
      <View style={styles.grid}>
        {WEEKDAYS.map((w, i) => (
          <Text key={i} variant="labelMedium" style={[styles.cell, styles.weekday, cellStyle, {color: theme.colors.onSurfaceVariant}]}>{w}</Text>
        ))}
        {cells.map((c, i) => {
          if (!c) return <View key={i} style={[styles.cell, cellStyle]} />;
          const list = byDay.get(c.getTime()) ?? [];
          const isSel = isSameDay(c, selected);
          const isToday = isSameDay(c, now);
          return (
            <Pressable key={i} style={[styles.cell, cellStyle]} onPress={() => setSelected(c)} testID={`day-${c.getDate()}`} accessibilityLabel={`${c.toDateString()}, ${list.length} tasks`}>
              <View style={[styles.day, isSel && {backgroundColor: theme.colors.primary}, !isSel && isToday && {borderWidth: 1, borderColor: theme.colors.primary}]}>
                <Text style={{color: isSel ? theme.colors.onPrimary : theme.colors.onSurface}}>{c.getDate()}</Text>
              </View>
              <View style={styles.dots}>
                {list.slice(0, 3).map((t, k) => (
                  <View key={k} style={[styles.dot, {backgroundColor: priorityColor(t.priority)}]} />
                ))}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text variant="titleSmall" style={styles.selTitle} testID="cal-selected">
        {selected.toLocaleDateString(undefined, {weekday: 'long', day: 'numeric', month: 'long'})} · {dayTasks.length} {dayTasks.length === 1 ? 'task' : 'tasks'}
      </Text>
      {loading ? (
        <ActivityIndicator style={{marginTop: 16}} />
      ) : error ? (
        <View style={styles.center}><Text>{error}</Text><Button onPress={load}>Retry</Button></View>
      ) : (
        <ScrollView contentContainerStyle={{paddingBottom: 96}}>
          {dayTasks.length === 0 && <Text style={{marginHorizontal: 20, color: theme.colors.onSurfaceVariant}}>No tasks due this day.</Text>}
          {dayTasks.map(t => (
            <TaskCard key={t.id} task={t} now={now} onPress={x => navigation.navigate('TaskDetail', {taskId: x.id})} onToggle={() => navigation.navigate('TaskDetail', {taskId: t.id})} />
          ))}
        </ScrollView>
      )}
      <FAB icon="plus" style={styles.fab} onPress={() => navigation.navigate('TaskEditor', {dueDate: selected.getTime()})} testID="cal-new-task" />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {alignItems: 'center', padding: 24},
  monthRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8},
  grid: {flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8},
  cell: {alignItems: 'center', justifyContent: 'center', height: 52, textAlign: 'center'},
  day: {width: 36, height: 36, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center'},
  weekday: {height: 28},
  dots: {flexDirection: 'row', height: 6, marginTop: 1},
  dot: {width: 5, height: 5, borderRadius: 3, marginHorizontal: 1},
  selTitle: {marginHorizontal: 20, marginTop: 12, marginBottom: 8},
  fab: {position: 'absolute', right: 16, bottom: 24},
});
