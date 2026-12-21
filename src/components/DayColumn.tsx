import React from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {Text, useTheme} from 'react-native-paper';
import type {CalendarItem} from '../utils/events';
import {priorityColor} from '../theme/priority';

export const ROW_HEIGHT = 56;
export const HOURS = Array.from({length: 24}, (_, i) => i);
export const TIMELINE_HEIGHT = ROW_HEIGHT * HOURS.length;

const fmtHour = (h: number) => (h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`);
const minutesOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes();

/**
 * One day's hourly timeline (00:00-23:00): tapping an empty hour starts a new event there (time-blocking); tapping an
 * item opens it. Used by both the Day view (one column) and the Week view (seven side by side).
 */
export function DayColumn({
  date,
  width,
  allDayItems,
  timedItems,
  conflicts,
  onPressSlot,
  onPressItem,
}: {
  date: Date;
  width: number;
  allDayItems: CalendarItem[];
  timedItems: CalendarItem[];
  conflicts: Set<string>;
  onPressSlot: (hour: number) => void;
  onPressItem: (item: CalendarItem) => void;
}) {
  const theme = useTheme();
  return (
    <View style={{width}}>
      {allDayItems.length > 0 && (
        <View style={styles.allDayStrip}>
          {allDayItems.map((it, i) => (
            <Pressable key={i} onPress={() => onPressItem(it)} style={[styles.allDayChip, {backgroundColor: it.kind === 'event' ? it.event.color : theme.colors.primary}]}>
              <Text numberOfLines={1} style={styles.allDayText}>{it.kind === 'event' ? it.event.title || 'Untitled event' : it.task.title || 'Untitled task'}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={{height: TIMELINE_HEIGHT}}>
        {HOURS.map(h => (
          <Pressable key={h} onPress={() => onPressSlot(h)} style={[styles.hourRow, {borderTopColor: theme.colors.outlineVariant}]} testID={`day-slot-${date.getDate()}-${h}`}>
            <Text variant="labelSmall" style={{color: theme.colors.onSurfaceVariant}}>{fmtHour(h)}</Text>
          </Pressable>
        ))}
        {timedItems.map((it, i) => {
          const start = it.kind === 'event' ? it.start : it.task.dueDate!;
          const end = it.kind === 'event' ? it.end : new Date(start.getTime() + 60_000);
          const top = (minutesOfDay(start) / 1440) * TIMELINE_HEIGHT;
          const height = Math.max(((end.getTime() - start.getTime()) / 60_000 / 1440) * TIMELINE_HEIGHT, 20);
          const id = it.kind === 'event' ? it.event.id : `task-${it.task.id}`;
          const color = it.kind === 'event' ? it.event.color : priorityColor(it.task.priority);
          const conflicted = it.kind === 'event' && conflicts.has(it.event.id);
          return (
            <Pressable
              key={id + i}
              onPress={() => onPressItem(it)}
              style={[styles.block, {top, height, left: 4, right: 4, backgroundColor: color + '33', borderLeftColor: color}, conflicted && styles.blockConflict]}
              testID={`day-item-${id}`}>
              <Text numberOfLines={Math.max(1, Math.floor(height / 16))} style={[styles.blockText, {color: theme.colors.onSurface}]}>
                {it.kind === 'event' ? it.event.title || 'Untitled event' : it.task.title || 'Untitled task'}
              </Text>
              {conflicted && <Text variant="labelSmall" style={{color: theme.colors.error}}>Conflict</Text>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  allDayStrip: {flexDirection: 'row', flexWrap: 'wrap', gap: 4, paddingVertical: 4, paddingHorizontal: 4},
  allDayChip: {borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, maxWidth: 160},
  allDayText: {color: '#FFFFFF', fontSize: 12},
  hourRow: {height: ROW_HEIGHT, borderTopWidth: StyleSheet.hairlineWidth, paddingLeft: 4, paddingTop: 2},
  block: {position: 'absolute', borderRadius: 4, borderLeftWidth: 3, padding: 4, overflow: 'hidden'},
  blockConflict: {borderLeftColor: '#D32F2F', borderLeftWidth: 4},
  blockText: {fontSize: 12, fontWeight: '600'},
});
