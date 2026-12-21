import React, {useCallback, useMemo, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {Appbar, Text, useTheme} from 'react-native-paper';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {eventsService} from '../../services/events/eventsService';
import {groupByDay} from '../../utils/events';
import {isSameDay} from '../../utils/taskViews';
import {monthCells} from './CalendarScreen';

type Props = NativeStackScreenProps<MainStackParamList, 'CalendarYear'>;
const MONTH_NAMES = Array.from({length: 12}, (_, m) => new Date(2000, m, 1).toLocaleDateString(undefined, {month: 'long'}));
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function CalendarYearScreen({route, navigation}: Props) {
  const theme = useTheme();
  const [year, setYear] = useState(() => (route.params?.date ? new Date(route.params.date) : new Date()).getFullYear());
  const [hasItems, setHasItems] = useState<Set<number>>(new Set());
  const now = new Date();

  const load = useCallback(async () => {
    try {
      const items = await eventsService.itemsForRange(new Date(year, 0, 1), new Date(year + 1, 0, 1));
      setHasItems(new Set(groupByDay(items).keys()));
    } catch {
      setHasItems(new Set());
    }
  }, [year]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useOnRemoteChange(() => void load());

  const months = useMemo(() => Array.from({length: 12}, (_, m) => monthCells(new Date(year, m, 1))), [year]);

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Action icon="chevron-left" onPress={() => setYear(y => y - 1)} testID="year-prev" accessibilityLabel="Previous year" />
        <Appbar.Content title={String(year)} />
        <Appbar.Action icon="chevron-right" onPress={() => setYear(y => y + 1)} testID="year-next" accessibilityLabel="Next year" />
      </Appbar.Header>
      <ScrollView contentContainerStyle={styles.grid}>
        {months.map((cells, m) => (
          <Pressable key={m} style={styles.monthBox} onPress={() => navigation.navigate('Calendar', {date: new Date(year, m, 1).getTime(), view: 'month'})} testID={`year-month-${m}`}>
            <Text variant="titleSmall" style={styles.monthTitle}>{MONTH_NAMES[m]}</Text>
            <View style={styles.weekRow}>
              {WEEKDAYS.map((w, i) => (
                <Text key={i} variant="labelSmall" style={[styles.miniCell, {color: theme.colors.onSurfaceVariant}]}>{w}</Text>
              ))}
            </View>
            <View style={styles.weekRow}>
              {cells.map((c, i) => {
                const active = c && hasItems.has(new Date(c.getFullYear(), c.getMonth(), c.getDate()).getTime());
                const isToday = c && isSameDay(c, now);
                return (
                  <Pressable
                    key={i}
                    disabled={!c}
                    style={styles.miniCell}
                    onPress={() => c && navigation.navigate('Calendar', {date: c.getTime(), view: 'day'})}
                    testID={c ? `year-day-${m}-${c.getDate()}` : undefined}>
                    {c && (
                      <View style={[styles.dayDot, isToday && {borderWidth: 1, borderColor: theme.colors.primary}]}>
                        <Text variant="labelSmall" style={{color: active ? theme.colors.primary : theme.colors.onSurface, fontWeight: active ? '700' : '400'}}>{c.getDate()}</Text>
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  grid: {flexDirection: 'row', flexWrap: 'wrap', padding: 8},
  monthBox: {width: '50%', padding: 8},
  monthTitle: {marginBottom: 4, textAlign: 'center'},
  weekRow: {flexDirection: 'row', flexWrap: 'wrap'},
  miniCell: {width: `${100 / 7}%`, alignItems: 'center', justifyContent: 'center', paddingVertical: 2},
  dayDot: {width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center'},
});
