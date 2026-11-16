import React, {useEffect, useState} from 'react';
import {ScrollView, StyleSheet, View} from 'react-native';
import {Button, Chip, Dialog, HelperText, List, Portal, SegmentedButtons, Text, TextInput, useTheme} from 'react-native-paper';
import type {Recurrence, RecurrenceFreq} from '../models/task';
import {pickDateTime} from './DateTimeField';

const OPTIONS: {key: RecurrenceFreq | 'none'; label: string}[] = [
  {key: 'none', label: 'Does not repeat'},
  {key: 'daily', label: 'Every day'},
  {key: 'weekly', label: 'Every week'},
  {key: 'monthly', label: 'Every month'},
  {key: 'yearly', label: 'Every year'},
  {key: 'custom', label: 'Custom…'},
];
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const fmt = (d: Date) => d.toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'});

type Props = {visible: boolean; value: Recurrence | null; onDismiss: () => void; onSave: (r: Recurrence | null) => void};

export function RecurrenceDialog({visible, value, onDismiss, onSave}: Props) {
  const theme = useTheme();
  const [freq, setFreq] = useState<RecurrenceFreq | 'none'>('none');
  const [interval, setInterval_] = useState('1');
  const [unit, setUnit] = useState<'day' | 'week' | 'month' | 'year'>('day');
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [until, setUntil] = useState<Date | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setFreq(value?.freq ?? 'none');
    setInterval_(String(value?.interval ?? 1));
    setUnit(value?.unit ?? 'day');
    setWeekdays(value?.byWeekday ?? []);
    setUntil(value?.until ?? null);
    setError('');
  }, [visible, value]);

  const weeklyLike = freq === 'weekly' || (freq === 'custom' && unit === 'week');
  const showInterval = freq !== 'none';
  const unitWord = freq === 'custom' ? unit : ({daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year'} as Record<string, string>)[freq] ?? '';

  const save = () => {
    if (freq === 'none') {
      onSave(null);
      onDismiss();
      return;
    }
    const n = Number(interval);
    if (!Number.isInteger(n) || n < 1 || n > 365) {
      setError('Enter a whole number from 1 to 365');
      return;
    }
    const r: Recurrence = {freq, interval: n};
    if (freq === 'custom') r.unit = unit;
    if (weeklyLike && weekdays.length) r.byWeekday = [...weekdays].sort();
    if (until) r.until = until;
    onSave(r);
    onDismiss();
  };

  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onDismiss} style={{maxHeight: '88%'}}>
        <Dialog.Title>Repeat</Dialog.Title>
        <Dialog.ScrollArea style={{paddingHorizontal: 0}}>
          <ScrollView keyboardShouldPersistTaps="handled">
            {OPTIONS.map(o => (
              <List.Item
                key={o.key}
                title={o.label}
                testID={`repeat-${o.key}`}
                onPress={() => setFreq(o.key)}
                right={p => (freq === o.key ? <List.Icon {...p} icon="check" color={theme.colors.primary} /> : null)}
              />
            ))}
            {showInterval && (
              <View style={styles.extra}>
                <View style={styles.row}>
                  <Text>Every</Text>
                  <TextInput disableFullscreenUI mode="outlined" dense value={interval} onChangeText={t => { setInterval_(t.replace(/[^0-9]/g, '')); setError(''); }} keyboardType="number-pad" style={styles.num} testID="repeat-interval" />
                  <Text>{unitWord}{Number(interval) === 1 ? '' : 's'}</Text>
                </View>
                {freq === 'custom' && (
                  <SegmentedButtons
                    style={{marginTop: 12}}
                    value={unit}
                    onValueChange={v => setUnit(v as typeof unit)}
                    buttons={[{value: 'day', label: 'Days', testID: 'unit-day'}, {value: 'week', label: 'Weeks', testID: 'unit-week'}, {value: 'month', label: 'Months', testID: 'unit-month'}, {value: 'year', label: 'Years', testID: 'unit-year'}]}
                  />
                )}
                {weeklyLike && (
                  <View style={{marginTop: 12}}>
                    <Text variant="labelMedium" style={{color: theme.colors.onSurfaceVariant}}>On these days (optional)</Text>
                    <View style={styles.days}>
                      {DAYS.map((d, i) => (
                        <Chip key={i} compact selected={weekdays.includes(i)} showSelectedCheck={false} accessibilityLabel={DAY_NAMES[i]} testID={`weekday-${i}`}
                          style={styles.day} onPress={() => setWeekdays(w => (w.includes(i) ? w.filter(x => x !== i) : [...w, i]))}>
                          {d}
                        </Chip>
                      ))}
                    </View>
                  </View>
                )}
                <View style={[styles.row, {marginTop: 12}]}>
                  <Text style={{flex: 1}}>{until ? `Ends ${fmt(until)}` : 'Never ends'}</Text>
                  {until ? (
                    <Button compact onPress={() => setUntil(null)} testID="repeat-until-clear">Clear</Button>
                  ) : null}
                  <Button compact onPress={() => pickDateTime('date', until ?? new Date(), d => setUntil(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59)))} testID="repeat-until">
                    {until ? 'Change' : 'Set end date'}
                  </Button>
                </View>
                <HelperText type="error" visible={!!error}>{error}</HelperText>
              </View>
            )}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button onPress={onDismiss}>Cancel</Button>
          <Button onPress={save} testID="repeat-save">Done</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  extra: {paddingHorizontal: 24, paddingBottom: 8},
  row: {flexDirection: 'row', alignItems: 'center'},
  num: {width: 72, marginHorizontal: 10, textAlign: 'center'},
  days: {flexDirection: 'row', flexWrap: 'wrap', marginTop: 6},
  day: {marginRight: 6, marginBottom: 6},
});
