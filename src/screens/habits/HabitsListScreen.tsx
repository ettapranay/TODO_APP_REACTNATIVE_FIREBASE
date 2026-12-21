import React, {useCallback, useState} from 'react';
import {ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View} from 'react-native';
import {Appbar, Button, Chip, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import type {Habit} from '../../models/habit';
import {habitsService} from '../../services/habits/habitsService';
import {currentStreak, isDueOn, todayKey} from '../../utils/habits';
import {orgColor} from '../../theme/noteColors';
import {friendlyError} from '../../utils/firebaseErrors';

type Props = NativeStackScreenProps<MainStackParamList, 'Habits'>;

export function HabitsListScreen({navigation}: Props) {
  const theme = useTheme();
  const [items, setItems] = useState<Habit[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      const p = await habitsService.listActive({pageSize: 100});
      setItems(p.items);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoaded(true);
      setRefreshing(false);
    }
  }, []);
  useFocusEffect(useCallback(() => void refresh(), [refresh]));
  useOnRemoteChange(() => void refresh());

  const now = new Date();
  const key = todayKey(now);
  const dueToday = items.filter(h => isDueOn(h, now));
  const doneToday = dueToday.filter(h => h.entries.some(e => e.date === key && e.done)).length;

  const toggle = async (h: Habit) => {
    setBusyId(h.id);
    try {
      await habitsService.toggleToday(h, key);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusyId(null);
      await refresh();
    }
  };

  const renderItem = ({item}: {item: Habit}) => {
    const due = isDueOn(item, now);
    const done = item.entries.some(e => e.date === key && e.done);
    const streak = currentStreak(item, now);
    return (
      <Pressable style={styles.row} onPress={() => navigation.navigate('HabitDetail', {habitId: item.id})} testID={`habit-${item.id}`}>
        <Pressable
          onPress={() => due && toggle(item)}
          disabled={!due || busyId === item.id}
          hitSlop={8}
          testID={`habit-toggle-${item.id}`}
          accessibilityLabel={done ? 'Mark as not done today' : 'Mark as done today'}>
          <MaterialDesignIcons
            name={done ? 'check-circle' : due ? 'checkbox-blank-circle-outline' : 'minus-circle-outline'}
            size={28}
            color={done ? orgColor(item.color) : due ? theme.colors.onSurfaceVariant : theme.colors.outlineVariant}
          />
        </Pressable>
        <View style={styles.text}>
          <Text variant="bodyLarge" numberOfLines={1}>{item.title || 'Untitled habit'}</Text>
          <Text variant="bodySmall" style={{color: theme.colors.onSurfaceVariant}}>{due ? 'Due today' : 'Not due today'}</Text>
        </View>
        {streak > 0 && <Chip compact icon="fire" testID={`habit-streak-${item.id}`}>{streak}</Chip>}
      </Pressable>
    );
  };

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
        <MaterialDesignIcons name="calendar-check-outline" size={64} color={theme.colors.outline} />
        <Text variant="titleMedium" style={styles.msg} testID="empty-title">No habits yet</Text>
        <Text style={{color: theme.colors.onSurfaceVariant, marginBottom: 16, textAlign: 'center'}}>Create a daily, weekly or monthly habit and track your streak.</Text>
        <Button mode="contained" onPress={() => navigation.navigate('HabitEditor')} testID="empty-create">Create habit</Button>
      </View>
    );
  else
    body = (
      <FlatList
        data={items}
        keyExtractor={h => h.id}
        renderItem={renderItem}
        contentContainerStyle={{paddingTop: 8, paddingBottom: 96}}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      />
    );

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title="Habits" subtitle={dueToday.length ? `${doneToday}/${dueToday.length} done today` : undefined} />
      </Appbar.Header>
      {body}
      <View style={[styles.fab, {flexDirection: 'row'}]}>
        <Button mode="contained-tonal" icon="target" onPress={() => navigation.navigate('Goals')} testID="go-to-goals" style={{marginRight: 8}}>Goals</Button>
        <Button mode="contained" icon="plus" onPress={() => navigation.navigate('HabitEditor')} testID="fab-new-habit">New habit</Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  msg: {marginVertical: 12, textAlign: 'center'},
  row: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, minHeight: 56},
  text: {flex: 1, marginLeft: 16, marginRight: 8},
  fab: {position: 'absolute', right: 16, bottom: 24},
});
