import React, {useCallback, useMemo, useState} from 'react';
import {ActivityIndicator, ScrollView, StyleSheet, useWindowDimensions, View, Pressable} from 'react-native';
import {Appbar, Button, FAB, SegmentedButtons, Text, useTheme} from 'react-native-paper';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import type {Event} from '../../models/event';
import {TaskCard} from '../../components/TaskCard';
import {EventCard} from '../../components/EventCard';
import {DayColumn} from '../../components/DayColumn';
import {eventsService} from '../../services/events/eventsService';
import {conflictingEventIds, groupByDay, itemStart, type CalendarItem} from '../../utils/events';
import {priorityColor} from '../../theme/priority';
import {friendlyError} from '../../utils/firebaseErrors';
import {addCalendarDays, dayRange, isSameDay, monthRange, startOfDay} from '../../utils/taskViews';

type Props = NativeStackScreenProps<MainStackParamList, 'Calendar'>;
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
type CalendarViewMode = 'month' | 'week' | 'day' | 'agenda';
const startOfWeek = (d: Date) => addCalendarDays(startOfDay(d), -d.getDay());

/** Cells of a month grid (Sunday first): leading blanks, the days, trailing blanks. */
export function monthCells(month: Date): (Date | null)[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = Array.from({length: first.getDay()}, () => null);
  for (let d = 1; d <= days; d++) cells.push(new Date(month.getFullYear(), month.getMonth(), d));
  while (cells.length % 7) cells.push(null);
  return cells;
}

export function CalendarScreen({route, navigation}: Props) {
  const theme = useTheme();
  const initialDate = route.params?.date ? new Date(route.params.date) : new Date();
  const [view, setView] = useState<CalendarViewMode>(route.params?.view ?? 'month');
  const [month, setMonth] = useState(() => new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));
  const [selected, setSelected] = useState(() => startOfDay(initialDate));
  const [agendaDays, setAgendaDays] = useState(60);
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fabOpen, setFabOpen] = useState(false);
  const now = new Date();

  const [rangeStart, rangeEnd] = useMemo((): [Date, Date] => {
    if (view === 'day') return dayRange(selected);
    if (view === 'week') return [startOfWeek(selected), addCalendarDays(startOfWeek(selected), 7)];
    if (view === 'agenda') return [startOfDay(selected), addCalendarDays(startOfDay(selected), agendaDays)];
    return monthRange(month);
  }, [view, selected, month, agendaDays]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setItems(await eventsService.itemsForRange(rangeStart, rangeEnd));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [rangeStart, rangeEnd]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useOnRemoteChange(() => void load());

  const byDay = useMemo(() => groupByDay(items), [items]);
  const conflicts = useMemo(() => conflictingEventIds(items), [items]);

  const cells = useMemo(() => monthCells(month), [month]);
  const {width: screenWidth} = useWindowDimensions();
  const cellStyle = {width: Math.floor((screenWidth - 16) / 7)};
  const dayItems = byDay.get(selected.getTime()) ?? [];
  const shiftMonth = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const shiftDay = (n: number) => setSelected(d => addCalendarDays(d, n));
  const shiftWeek = (n: number) => setSelected(d => addCalendarDays(d, 7 * n));

  const openEvent = (e: Event) => navigation.navigate('EventEditor', {eventId: e.id});
  const openItem = (it: CalendarItem) => (it.kind === 'event' ? openEvent(it.event) : navigation.navigate('TaskDetail', {taskId: it.task.id}));
  const newEventAt = (d: Date) => navigation.navigate('EventEditor', {start: d.getTime()});

  const title =
    view === 'month' ? month.toLocaleDateString(undefined, {month: 'long', year: 'numeric'})
    : view === 'week' ? `${startOfWeek(selected).toLocaleDateString(undefined, {day: 'numeric', month: 'short'})} - ${addCalendarDays(startOfWeek(selected), 6).toLocaleDateString(undefined, {day: 'numeric', month: 'short'})}`
    : view === 'day' ? selected.toLocaleDateString(undefined, {weekday: 'long', day: 'numeric', month: 'long'})
    : 'Agenda';

  const goToday = () => {
    const t = new Date();
    setMonth(new Date(t.getFullYear(), t.getMonth(), 1));
    setSelected(startOfDay(t));
  };

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title={title} />
        <Appbar.Action icon="calendar-today" onPress={goToday} testID="cal-today" accessibilityLabel="Go to today" />
        <Appbar.Action icon="calendar-blank-multiple" onPress={() => navigation.navigate('CalendarYear', {date: selected.getTime()})} testID="cal-year" accessibilityLabel="Year view" />
      </Appbar.Header>

      <SegmentedButtons
        value={view}
        onValueChange={v => setView(v as CalendarViewMode)}
        style={styles.segmented}
        buttons={[
          {value: 'month', label: 'Month'},
          {value: 'week', label: 'Week'},
          {value: 'day', label: 'Day'},
          {value: 'agenda', label: 'Agenda'},
        ]}
      />

      {view === 'month' && (
        <>
          <View style={styles.monthRow}>
            <Appbar.Action icon="chevron-left" onPress={() => shiftMonth(-1)} testID="cal-prev" accessibilityLabel="Previous month" />
            <Appbar.Action icon="chevron-right" onPress={() => shiftMonth(1)} testID="cal-next" accessibilityLabel="Next month" />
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
                <Pressable key={i} style={[styles.cell, cellStyle]} onPress={() => setSelected(c)} testID={`day-${c.getDate()}`} accessibilityLabel={`${c.toDateString()}, ${list.length} items`}>
                  <View style={[styles.day, isSel && {backgroundColor: theme.colors.primary}, !isSel && isToday && {borderWidth: 1, borderColor: theme.colors.primary}]}>
                    <Text style={{color: isSel ? theme.colors.onPrimary : theme.colors.onSurface}}>{c.getDate()}</Text>
                  </View>
                  <View style={styles.dots}>
                    {list.slice(0, 3).map((it, k) => (
                      <View key={k} style={[styles.dot, {backgroundColor: it.kind === 'event' ? it.event.color : priorityColor(it.task.priority)}]} />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>
          <Text variant="titleSmall" style={styles.selTitle} testID="cal-selected">
            {selected.toLocaleDateString(undefined, {weekday: 'long', day: 'numeric', month: 'long'})} · {dayItems.length} {dayItems.length === 1 ? 'item' : 'items'}
          </Text>
        </>
      )}

      {view === 'week' && (
        <View style={styles.monthRow}>
          <Appbar.Action icon="chevron-left" onPress={() => shiftWeek(-1)} testID="cal-prev" accessibilityLabel="Previous week" />
          <Appbar.Action icon="chevron-right" onPress={() => shiftWeek(1)} testID="cal-next" accessibilityLabel="Next week" />
        </View>
      )}
      {view === 'day' && (
        <View style={styles.monthRow}>
          <Appbar.Action icon="chevron-left" onPress={() => shiftDay(-1)} testID="cal-prev" accessibilityLabel="Previous day" />
          <Appbar.Action icon="chevron-right" onPress={() => shiftDay(1)} testID="cal-next" accessibilityLabel="Next day" />
        </View>
      )}

      {loading ? (
        <ActivityIndicator style={{marginTop: 16}} />
      ) : error ? (
        <View style={styles.center}><Text>{error}</Text><Button onPress={load}>Retry</Button></View>
      ) : view === 'month' ? (
        <ScrollView contentContainerStyle={{paddingBottom: 96}}>
          {dayItems.length === 0 && <Text style={{marginHorizontal: 20, color: theme.colors.onSurfaceVariant}}>Nothing on this day.</Text>}
          {dayItems.map((it, i) =>
            it.kind === 'task' ? (
              <TaskCard key={`t-${it.task.id}`} task={it.task} now={now} onPress={x => navigation.navigate('TaskDetail', {taskId: x.id})} onToggle={() => navigation.navigate('TaskDetail', {taskId: it.task.id})} />
            ) : (
              <EventCard key={`e-${it.event.id}-${i}`} event={it.event} start={it.start} end={it.end} conflict={conflicts.has(it.event.id)} onPress={openEvent} />
            ),
          )}
        </ScrollView>
      ) : view === 'day' ? (
        <ScrollView contentContainerStyle={{paddingBottom: 96}}>
          <DayColumn
            date={selected}
            width={screenWidth}
            allDayItems={dayItems.filter(it => it.kind === 'event' && it.event.allDay)}
            timedItems={dayItems.filter(it => it.kind === 'task' || !it.event.allDay)}
            conflicts={conflicts}
            onPressSlot={h => newEventAt(new Date(selected.getFullYear(), selected.getMonth(), selected.getDate(), h))}
            onPressItem={openItem}
          />
        </ScrollView>
      ) : view === 'week' ? (
        <ScrollView horizontal contentContainerStyle={{paddingBottom: 96}}>
          <View style={styles.weekHeaderRow}>
            {Array.from({length: 7}, (_, i) => addCalendarDays(startOfWeek(selected), i)).map((d, i) => {
              const colWidth = Math.max(Math.floor(screenWidth / 3), 120);
              const dItems = byDay.get(d.getTime()) ?? [];
              return (
                <View key={i} style={{width: colWidth}}>
                  <Pressable onPress={() => { setSelected(d); setView('day'); }} style={styles.weekDayHeader} testID={`week-day-${i}`}>
                    <Text variant="labelMedium" style={isSameDay(d, now) ? {color: theme.colors.primary, fontWeight: '700'} : undefined}>
                      {d.toLocaleDateString(undefined, {weekday: 'short', day: 'numeric'})}
                    </Text>
                  </Pressable>
                  <DayColumn
                    date={d}
                    width={colWidth}
                    allDayItems={dItems.filter(it => it.kind === 'event' && it.event.allDay)}
                    timedItems={dItems.filter(it => it.kind === 'task' || !it.event.allDay)}
                    conflicts={conflicts}
                    onPressSlot={h => newEventAt(new Date(d.getFullYear(), d.getMonth(), d.getDate(), h))}
                    onPressItem={openItem}
                  />
                </View>
              );
            })}
          </View>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={{paddingBottom: 96}}>
          {items.length === 0 && <Text style={{marginHorizontal: 20, color: theme.colors.onSurfaceVariant}}>Nothing coming up.</Text>}
          {[...byDay.entries()].sort(([a], [b]) => a - b).map(([key, dItems]) => (
            <View key={key}>
              <Text variant="titleSmall" style={styles.agendaHeader}>{new Date(key).toLocaleDateString(undefined, {weekday: 'long', day: 'numeric', month: 'long'})}</Text>
              {dItems
                .sort((a, b) => itemStart(a).getTime() - itemStart(b).getTime())
                .map((it, i) =>
                  it.kind === 'task' ? (
                    <TaskCard key={`t-${it.task.id}`} task={it.task} now={now} onPress={x => navigation.navigate('TaskDetail', {taskId: x.id})} onToggle={() => navigation.navigate('TaskDetail', {taskId: it.task.id})} />
                  ) : (
                    <EventCard key={`e-${it.event.id}-${i}`} event={it.event} start={it.start} end={it.end} conflict={conflicts.has(it.event.id)} onPress={openEvent} />
                  ),
                )}
            </View>
          ))}
          {items.length > 0 && <Button onPress={() => setAgendaDays(n => n + 60)} style={{marginHorizontal: 16}} testID="agenda-load-more">Load more</Button>}
        </ScrollView>
      )}

      <FAB.Group
        open={fabOpen}
        visible
        icon={fabOpen ? 'close' : 'plus'}
        onStateChange={({open}) => setFabOpen(open)}
        actions={[
          {icon: 'calendar-plus', label: 'New event', onPress: () => newEventAt(selected), testID: 'cal-new-event'},
          {icon: 'checkbox-marked-circle-plus-outline', label: 'New task', onPress: () => navigation.navigate('TaskEditor', {dueDate: selected.getTime()}), testID: 'cal-new-task'},
        ]}
        style={styles.fab}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {alignItems: 'center', padding: 24},
  segmented: {marginHorizontal: 16, marginTop: 4},
  monthRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8},
  grid: {flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8},
  cell: {alignItems: 'center', justifyContent: 'center', height: 52, textAlign: 'center'},
  day: {width: 36, height: 36, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center'},
  weekday: {height: 28},
  dots: {flexDirection: 'row', height: 6, marginTop: 1},
  dot: {width: 5, height: 5, borderRadius: 3, marginHorizontal: 1},
  selTitle: {marginHorizontal: 20, marginTop: 12, marginBottom: 8},
  weekHeaderRow: {flexDirection: 'row'},
  weekDayHeader: {alignItems: 'center', paddingVertical: 6},
  agendaHeader: {marginHorizontal: 16, marginTop: 16, marginBottom: 4},
  fab: {},
});
