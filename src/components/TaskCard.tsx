import React, {memo} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {Card, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import type {Task} from '../models/task';
import {priorityColor, priorityLabel, statusLabel} from '../theme/priority';
import {describeRecurrence} from '../utils/recurrence';
import {formatDue, isOverdue} from '../utils/taskViews';

type Props = {task: Task; now: Date; onPress: (t: Task) => void; onToggle: (t: Task) => void; onLongPress?: (t: Task) => void};

export const TaskCard = memo(function TaskCard({task, now, onPress, onToggle, onLongPress}: Props) {
  const theme = useTheme();
  const overdue = isOverdue(task.dueDate, task.isCompleted, now);
  const subDone = task.subtasks.filter(s => s.done).length;
  const muted = theme.colors.onSurfaceVariant;
  return (
    <Card mode="contained" style={[styles.card, {backgroundColor: theme.colors.surfaceVariant}]} onPress={() => onPress(task)} onLongPress={() => onLongPress?.(task)} testID={`task-${task.id}`}>
      <Card.Content style={styles.row}>
        <Pressable onPress={() => onToggle(task)} hitSlop={10} testID={`task-check-${task.id}`} accessibilityLabel={task.isCompleted ? 'Mark as not done' : 'Mark as done'}>
          <MaterialDesignIcons
            name={task.isCompleted ? 'checkbox-marked-circle' : task.status === 'cancelled' ? 'close-circle-outline' : 'checkbox-blank-circle-outline'}
            size={28}
            color={task.isCompleted ? theme.colors.primary : priorityColor(task.priority)}
          />
        </Pressable>
        <View style={styles.body}>
          <Text variant="titleMedium" numberOfLines={2} style={task.isCompleted || task.status === 'cancelled' ? styles.done : undefined}>
            {task.title}
          </Text>
          <View style={styles.meta}>
            {task.dueDate && (
              <View style={styles.metaItem}>
                <MaterialDesignIcons name="calendar-clock-outline" size={14} color={overdue ? theme.colors.error : muted} />
                <Text variant="labelMedium" style={{color: overdue ? theme.colors.error : muted, marginLeft: 4}} testID="task-due">
                  {formatDue(task.dueDate, now)}
                  {overdue ? ' · Overdue' : ''}
                </Text>
              </View>
            )}
            {(task.priority === 'high' || task.priority === 'urgent') && (
              <View style={styles.metaItem}>
                <MaterialDesignIcons name="flag" size={14} color={priorityColor(task.priority)} />
                <Text variant="labelMedium" style={{color: priorityColor(task.priority), marginLeft: 3}}>{priorityLabel(task.priority)}</Text>
              </View>
            )}
            {task.recurrence && (
              <View style={styles.metaItem} accessibilityLabel={describeRecurrence(task.recurrence)}>
                <MaterialDesignIcons name="repeat" size={14} color={muted} />
              </View>
            )}
            {task.subtasks.length > 0 && (
              <View style={styles.metaItem}>
                <MaterialDesignIcons name="format-list-checks" size={14} color={muted} />
                <Text variant="labelMedium" style={{color: muted, marginLeft: 3}}>{subDone}/{task.subtasks.length}</Text>
              </View>
            )}
            {task.dependsOn.length > 0 && !task.isCompleted && (
              <View style={styles.metaItem} testID="task-has-deps">
                <MaterialDesignIcons name="link-variant" size={14} color={muted} />
              </View>
            )}
            {(task.status === 'in_progress' || task.status === 'cancelled') && (
              <Text variant="labelMedium" style={{color: muted}}>{statusLabel(task.status)}</Text>
            )}
          </View>
        </View>
      </Card.Content>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {marginHorizontal: 16, marginBottom: 8, borderRadius: 16},
  row: {flexDirection: 'row', alignItems: 'flex-start'},
  body: {flex: 1, marginLeft: 12},
  meta: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 4},
  metaItem: {flexDirection: 'row', alignItems: 'center', marginRight: 12, marginTop: 2},
  done: {textDecorationLine: 'line-through', opacity: 0.6},
});
