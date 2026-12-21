import React, {useCallback, useState} from 'react';
import {ActivityIndicator, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {Appbar, Card, Chip, Snackbar, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import type {Task} from '../../models/task';
import {tasksService} from '../../services/tasks/tasksService';
import {KANBAN_COLUMNS, type KanbanBucket} from '../../utils/taskDeps';
import {priorityColor} from '../../theme/priority';
import {friendlyError} from '../../utils/firebaseErrors';

type Props = NativeStackScreenProps<MainStackParamList, 'Board'>;

const COLUMNS: {key: KanbanBucket; label: string}[] = [...KANBAN_COLUMNS, {key: 'completed', label: 'Completed'}];

/** A lightweight Kanban board: no drag-and-drop (no gesture library in this project) - cards move with left/right buttons instead. */
export function KanbanScreen({navigation}: Props) {
  const theme = useTheme();
  const [board, setBoard] = useState<Record<KanbanBucket, Task[]> | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const load = useCallback(async () => {
    try {
      setBoard(await tasksService.board());
    } catch (e) {
      setToast(friendlyError(e));
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));
  useOnRemoteChange(() => void load());

  const move = async (t: Task, dir: -1 | 1) => {
    const openCols = KANBAN_COLUMNS.map(c => c.key);
    const i = openCols.indexOf(t.boardColumn);
    const next = openCols[i + dir];
    if (!next) return;
    setBusyId(t.id);
    try {
      await tasksService.moveToColumn(t, next);
      await load();
    } catch (e) {
      setToast(friendlyError(e));
    } finally {
      setBusyId(null);
    }
  };

  if (!board) return <View style={[styles.center, {backgroundColor: theme.colors.background}]}><ActivityIndicator /></View>;

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title="Board" />
      </Appbar.Header>
      <ScrollView horizontal contentContainerStyle={styles.board} showsHorizontalScrollIndicator={false}>
        {COLUMNS.map(col => {
          const tasks = board[col.key];
          const openIndex = KANBAN_COLUMNS.findIndex(c => c.key === col.key);
          return (
            <View key={col.key} style={styles.column} testID={`board-column-${col.key}`}>
              <Text variant="labelLarge" style={styles.columnTitle}>{col.label} · {tasks.length}</Text>
              <ScrollView>
                {tasks.map(t => (
                  <Card key={t.id} style={styles.card} onPress={() => navigation.navigate('TaskDetail', {taskId: t.id})} testID={`board-card-${t.id}`}>
                    <Card.Content style={styles.cardContent}>
                      <View style={[styles.flag, {backgroundColor: priorityColor(t.priority)}]} />
                      <Text numberOfLines={2} style={styles.cardTitle}>{t.title || 'Untitled task'}</Text>
                    </Card.Content>
                    {openIndex >= 0 && (
                      <Card.Actions style={styles.cardActions}>
                        <Pressable disabled={openIndex === 0 || busyId === t.id} onPress={() => move(t, -1)} hitSlop={8} testID={`board-left-${t.id}`} accessibilityLabel="Move to previous column">
                          <MaterialDesignIcons name="chevron-left" size={22} color={openIndex > 0 && busyId !== t.id ? theme.colors.onSurfaceVariant : theme.colors.outlineVariant} />
                        </Pressable>
                        <Pressable disabled={openIndex === KANBAN_COLUMNS.length - 1 || busyId === t.id} onPress={() => move(t, 1)} hitSlop={8} testID={`board-right-${t.id}`} accessibilityLabel="Move to next column">
                          <MaterialDesignIcons name="chevron-right" size={22} color={openIndex < KANBAN_COLUMNS.length - 1 && busyId !== t.id ? theme.colors.onSurfaceVariant : theme.colors.outlineVariant} />
                        </Pressable>
                      </Card.Actions>
                    )}
                  </Card>
                ))}
                {tasks.length === 0 && <Chip compact style={styles.empty}>Empty</Chip>}
              </ScrollView>
            </View>
          );
        })}
      </ScrollView>
      <Snackbar visible={!!toast} onDismiss={() => setToast('')} duration={5000}>{toast}</Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center'},
  board: {padding: 12},
  column: {width: 220, marginRight: 12},
  columnTitle: {marginBottom: 8, marginLeft: 4},
  card: {marginBottom: 8},
  cardContent: {flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 10},
  cardTitle: {flex: 1, marginLeft: 8},
  cardActions: {justifyContent: 'space-between', paddingTop: 0},
  flag: {width: 8, height: 8, borderRadius: 4, marginTop: 6},
  empty: {alignSelf: 'flex-start', marginLeft: 4, opacity: 0.6},
});
