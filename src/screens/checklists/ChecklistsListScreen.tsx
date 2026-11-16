import React, {useCallback, useState} from 'react';
import {ActivityIndicator, FlatList, RefreshControl, StyleSheet, View} from 'react-native';
import {Appbar, Button, Dialog, FAB, List, Portal, Snackbar, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {ConflictError} from '../../models/common';
import type {Checklist} from '../../models/organization';
import {ChecklistCard} from '../../components/ChecklistCard';
import {checklistsService} from '../../services/checklists/checklistsService';
import {friendlyError} from '../../utils/firebaseErrors';

type Props = NativeStackScreenProps<MainStackParamList, 'Checklists'>;

export function ChecklistsListScreen({navigation}: Props) {
  const theme = useTheme();
  const [items, setItems] = useState<Checklist[]>([]);
  const [cursor, setCursor] = useState<unknown | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [target, setTarget] = useState<Checklist | null>(null);
  const [actions, setActions] = useState(false);
  const [toast, setToast] = useState<{text: string; undo?: () => Promise<void>} | null>(null);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setError('');
    try {
      const p = await checklistsService.listActive();
      setItems(p.items);
      setCursor(p.cursor);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoaded(true);
      setRefreshing(false);
    }
  }, []);
  useFocusEffect(useCallback(() => void refresh(), [refresh]));
  useOnRemoteChange(() => void refresh());

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const p = await checklistsService.listActive({cursor});
      setItems(prev => [...prev, ...p.items]);
      setCursor(p.cursor);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const guard = async (fn: () => Promise<unknown>, after?: {text: string; undo?: () => Promise<void>}) => {
    try {
      await fn();
      if (after) setToast(after);
    } catch (e) {
      setToast({text: e instanceof ConflictError ? 'This checklist changed elsewhere. List refreshed.' : friendlyError(e)});
    }
    await refresh();
  };

  const open = (c: Checklist) => navigation.navigate('ChecklistEditor', {checklistId: c.id});
  const longPress = (c: Checklist) => {
    setTarget(c);
    setActions(true);
  };
  const run = (fn: () => void) => {
    setActions(false);
    fn();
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
        <MaterialDesignIcons name="checkbox-multiple-marked-outline" size={64} color={theme.colors.outline} />
        <Text variant="titleMedium" style={styles.msg} testID="empty-title">No checklists yet</Text>
        <Text style={{color: theme.colors.onSurfaceVariant, marginBottom: 16, textAlign: 'center'}}>Make a shopping list or a to-do list and tick items off.</Text>
        <Button mode="contained" onPress={() => navigation.navigate('ChecklistEditor')} testID="empty-create">Create checklist</Button>
      </View>
    );
  else
    body = (
      <FlatList
        data={items}
        keyExtractor={c => c.id}
        renderItem={({item}) => <ChecklistCard checklist={item} onPress={open} onLongPress={longPress} />}
        contentContainerStyle={{paddingTop: 8, paddingBottom: 96}}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={loadingMore ? <ActivityIndicator style={{margin: 16}} /> : undefined}
      />
    );

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title="Checklists" />
      </Appbar.Header>
      {body}
      <FAB icon="plus" style={styles.fab} onPress={() => navigation.navigate('ChecklistEditor')} testID="fab-new-checklist" />

      <Portal>
        <Dialog visible={actions} onDismiss={() => setActions(false)}>
          <Dialog.Title numberOfLines={1}>{target?.title || 'Untitled checklist'}</Dialog.Title>
          <Dialog.Content style={{paddingHorizontal: 0}}>
            <List.Item title="Duplicate" left={p => <List.Icon {...p} icon="content-copy" />} testID="cl-action-duplicate"
              onPress={() => run(() => target && guard(() => checklistsService.duplicate(target), {text: 'Checklist duplicated'}))} />
            <List.Item title="Convert to task" left={p => <List.Icon {...p} icon="check-circle-outline" />} testID="cl-action-task"
              onPress={() => run(() => target && guard(() => checklistsService.convertToTask(target), {text: 'Task created from checklist'}))} />
            <List.Item title="Move to trash" left={p => <List.Icon {...p} icon="delete-outline" />} testID="cl-action-delete"
              onPress={() =>
                run(() => {
                  const c = target;
                  if (c) guard(() => checklistsService.moveToTrash(c), {text: 'Moved to trash', undo: async () => void (await checklistsService.restore({...c, version: c.version + 1}))});
                })
              } />
          </Dialog.Content>
        </Dialog>
      </Portal>
      <Snackbar
        visible={!!toast}
        onDismiss={() => setToast(null)}
        duration={6000}
        action={toast?.undo ? {label: 'Undo', onPress: () => guard(toast.undo!)} : undefined}>
        {toast?.text ?? ''}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  msg: {marginVertical: 12, textAlign: 'center'},
  fab: {position: 'absolute', right: 16, bottom: 24},
});
