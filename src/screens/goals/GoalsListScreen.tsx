import React, {useCallback, useState} from 'react';
import {ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View} from 'react-native';
import {Appbar, Button, ProgressBar, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import type {Goal} from '../../models/goal';
import type {Task} from '../../models/task';
import {goalsService} from '../../services/goals/goalsService';
import {tasksRepository} from '../../repositories';
import {resolvedProgress} from '../../utils/goals';
import {friendlyError} from '../../utils/firebaseErrors';

type Props = NativeStackScreenProps<MainStackParamList, 'Goals'>;

export function GoalsListScreen({navigation}: Props) {
  const theme = useTheme();
  const [items, setItems] = useState<Goal[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      const [p, allTasks] = await Promise.all([goalsService.listActive({pageSize: 100}), tasksRepository.listEverything()]);
      setItems(p.items);
      setTasks(allTasks);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoaded(true);
      setRefreshing(false);
    }
  }, []);
  useFocusEffect(useCallback(() => void refresh(), [refresh]));
  useOnRemoteChange(() => void refresh());

  const renderItem = ({item}: {item: Goal}) => {
    const pct = resolvedProgress(item, tasks);
    return (
      <Pressable style={styles.row} onPress={() => navigation.navigate('GoalEditor', {goalId: item.id})} testID={`goal-${item.id}`}>
        <View style={styles.rowTop}>
          <Text variant="bodyLarge" numberOfLines={1} style={styles.title}>{item.title || 'Untitled goal'}</Text>
          <Text variant="labelMedium" style={{color: theme.colors.onSurfaceVariant}} testID={`goal-pct-${item.id}`}>{pct}%</Text>
        </View>
        <ProgressBar progress={pct / 100} style={styles.bar} />
        {item.status !== 'active' && <Text variant="labelSmall" style={{color: theme.colors.onSurfaceVariant, marginTop: 4}}>{item.status === 'completed' ? 'Completed' : 'Abandoned'}</Text>}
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
        <MaterialDesignIcons name="target" size={64} color={theme.colors.outline} />
        <Text variant="titleMedium" style={styles.msg} testID="empty-title">No goals yet</Text>
        <Text style={{color: theme.colors.onSurfaceVariant, marginBottom: 16, textAlign: 'center'}}>Set a long-term goal and track progress manually or from linked tasks.</Text>
        <Button mode="contained" onPress={() => navigation.navigate('GoalEditor')} testID="empty-create">Create goal</Button>
      </View>
    );
  else
    body = (
      <FlatList
        data={items}
        keyExtractor={g => g.id}
        renderItem={renderItem}
        contentContainerStyle={{paddingTop: 8, paddingBottom: 96}}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      />
    );

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title="Goals" />
      </Appbar.Header>
      {body}
      <Button mode="contained" icon="plus" style={styles.fab} onPress={() => navigation.navigate('GoalEditor')} testID="fab-new-goal">New goal</Button>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  msg: {marginVertical: 12, textAlign: 'center'},
  row: {paddingHorizontal: 16, paddingVertical: 12},
  rowTop: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6},
  title: {flex: 1, marginRight: 8},
  bar: {height: 8, borderRadius: 4},
  fab: {position: 'absolute', right: 16, bottom: 24},
});
