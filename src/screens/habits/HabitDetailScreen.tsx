import React, {useCallback, useState} from 'react';
import {ActivityIndicator, ScrollView, StyleSheet, View} from 'react-native';
import {Appbar, Button, Card, Text, useTheme} from 'react-native-paper';
import {useFocusEffect} from '@react-navigation/native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import type {Habit} from '../../models/habit';
import {habitsService} from '../../services/habits/habitsService';
import {bestStreak, currentStreak, dateKey, isDueOn, missedCount} from '../../utils/habits';
import {orgColor} from '../../theme/noteColors';
import {friendlyError} from '../../utils/firebaseErrors';

type Props = NativeStackScreenProps<MainStackParamList, 'HabitDetail'>;
const WEEKS = 10;

export function HabitDetailScreen({route, navigation}: Props) {
  const theme = useTheme();
  const [habit, setHabit] = useState<Habit | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setHabit(await habitsService.get(route.params.habitId));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoaded(true);
    }
  }, [route.params.habitId]);
  useFocusEffect(useCallback(() => void load(), [load]));

  if (!loaded) return <View style={[styles.center, {backgroundColor: theme.colors.background}]}><ActivityIndicator /></View>;
  if (error || !habit) {
    return (
      <View style={[styles.center, {backgroundColor: theme.colors.background}]}>
        <Text style={{marginBottom: 12}}>{error || 'Habit not found'}</Text>
        <Button mode="contained" onPress={() => navigation.goBack()}>Back</Button>
      </View>
    );
  }

  const today = new Date();
  const streak = currentStreak(habit, today);
  const best = bestStreak(habit);
  const since = new Date(today);
  since.setDate(since.getDate() - WEEKS * 7);
  const missed = missedCount(habit, since, today);
  const color = orgColor(habit.color);

  const done = new Set(habit.entries.filter(e => e.done).map(e => e.date));
  const start = new Date(today);
  start.setDate(start.getDate() - (WEEKS * 7 - 1));
  const days: Date[] = [];
  for (let i = 0; i < WEEKS * 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    days.push(d);
  }
  const weeks: Date[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title={habit.title || 'Untitled habit'} />
        <Appbar.Action icon="pencil-outline" onPress={() => navigation.navigate('HabitEditor', {habitId: habit.id})} testID="hd-edit" accessibilityLabel="Edit habit" />
      </Appbar.Header>
      <ScrollView contentContainerStyle={{padding: 16}}>
        <View style={styles.statsRow}>
          <Card mode="contained" style={styles.statCard}>
            <Card.Content>
              <Text variant="headlineSmall" testID="hd-streak">{streak}</Text>
              <Text variant="bodySmall">Current streak</Text>
            </Card.Content>
          </Card>
          <Card mode="contained" style={styles.statCard}>
            <Card.Content>
              <Text variant="headlineSmall" testID="hd-best">{best}</Text>
              <Text variant="bodySmall">Best streak</Text>
            </Card.Content>
          </Card>
          <Card mode="contained" style={styles.statCard}>
            <Card.Content>
              <Text variant="headlineSmall" testID="hd-missed">{missed}</Text>
              <Text variant="bodySmall">Missed ({WEEKS * 7}d)</Text>
            </Card.Content>
          </Card>
        </View>

        <Text variant="labelLarge" style={styles.sectionLabel}>Last {WEEKS * 7} days</Text>
        <View style={styles.heatmap}>
          {weeks.map((week, wi) => (
            <View key={wi} style={styles.weekCol}>
              {week.map((d, di) => {
                const k = dateKey(d);
                const due = isDueOn(habit, d);
                const isDone = done.has(k);
                const bg = isDone ? color : due ? theme.colors.surfaceVariant : 'transparent';
                return <View key={di} style={[styles.cell, {backgroundColor: bg, borderColor: theme.colors.outlineVariant}]} testID={`hd-cell-${k}`} />;
              })}
            </View>
          ))}
        </View>

        {!!habit.description && <Text style={{marginTop: 16, color: theme.colors.onSurfaceVariant}}>{habit.description}</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  statsRow: {flexDirection: 'row', gap: 8},
  statCard: {flex: 1},
  sectionLabel: {marginTop: 20, marginBottom: 8},
  heatmap: {flexDirection: 'row', gap: 4},
  weekCol: {gap: 4},
  cell: {width: 16, height: 16, borderRadius: 3, borderWidth: 1},
});
