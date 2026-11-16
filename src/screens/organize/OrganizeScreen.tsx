import React, {useCallback, useState} from 'react';
import {ActivityIndicator, FlatList, StyleSheet, View} from 'react-native';
import {Appbar, Button, Dialog, FAB, List, Menu, Portal, SegmentedButtons, Snackbar, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {ConflictError} from '../../models/common';
import type {Category, Folder} from '../../models/organization';
import {OrgFormDialog} from '../../components/OrgDialogs';
import {useOrganization} from '../../hooks/useOrganization';
import {categoriesService, foldersService} from '../../services/organization/organizationService';
import {orgColor} from '../../theme/noteColors';
import {friendlyError} from '../../utils/firebaseErrors';

type Props = NativeStackScreenProps<MainStackParamList, 'Organize'>;
type Item = Folder | Category;

export function OrganizeScreen({navigation, route}: Props) {
  const theme = useTheme();
  const [tab, setTab] = useState<'folders' | 'categories'>(route.params?.tab ?? 'folders');
  const {folders, categories, loaded, reload} = useOrganization();
  const [form, setForm] = useState<{mode: 'create' | 'rename'; item?: Item} | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Item | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  useFocusEffect(useCallback(() => void reload(), [reload]));
  useOnRemoteChange(() => void reload());

  const isFolders = tab === 'folders';
  const items: Item[] = isFolders ? folders : categories;
  const noun = isFolders ? 'folder' : 'category';
  const service = isFolders ? foldersService : categoriesService;

  const submit = async (name: string, color: string) => {
    if (form?.mode === 'rename' && form.item) await service.update(form.item, {name, color});
    else await service.create({name, color});
    await reload();
  };

  const remove = async () => {
    const item = confirm;
    if (!item) return;
    setBusy(true);
    try {
      const moved = await (isFolders ? foldersService.remove(item as Folder) : categoriesService.remove(item as Category));
      setToast(`${isFolders ? 'Folder' : 'Category'} "${item.name}" deleted. ${moved} item${moved === 1 ? '' : 's'} kept${isFolders ? ' (now in no folder)' : ' (now without a category)'}.`);
    } catch (e) {
      setToast(e instanceof ConflictError ? e.message : friendlyError(e));
    } finally {
      setBusy(false);
      setConfirm(null);
      await reload();
    }
  };

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title="Folders & categories" />
      </Appbar.Header>
      <SegmentedButtons
        style={styles.tabs}
        value={tab}
        onValueChange={v => setTab(v as typeof tab)}
        buttons={[{value: 'folders', label: 'Folders', icon: 'folder-outline', testID: 'tab-folders'}, {value: 'categories', label: 'Categories', icon: 'shape-outline', testID: 'tab-categories'}]}
      />
      {!loaded ? (
        <ActivityIndicator style={styles.center} />
      ) : items.length === 0 ? (
        <View style={styles.center}>
          <MaterialDesignIcons name={isFolders ? 'folder-plus-outline' : 'shape-plus-outline'} size={64} color={theme.colors.outline} />
          <Text variant="titleMedium" style={styles.msg} testID="empty-title">No {isFolders ? 'folders' : 'categories'} yet</Text>
          <Text style={{color: theme.colors.onSurfaceVariant, textAlign: 'center', marginBottom: 16}}>
            {isFolders ? 'Folders group your notes, tasks and checklists.' : 'Categories label your notes and tasks.'}
          </Text>
          <Button mode="contained" onPress={() => setForm({mode: 'create'})} testID="empty-create">Create {noun}</Button>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={i => i.id}
          contentContainerStyle={{paddingBottom: 96}}
          renderItem={({item}) => (
            <List.Item
              title={item.name}
              testID={`org-${item.name}`}
              left={p => <List.Icon {...p} icon={isFolders ? 'folder' : 'shape'} color={orgColor(item.color)} />}
              onPress={() => navigation.navigate('CollectionDetail', {kind: isFolders ? 'folder' : 'category', id: item.id})}
              right={() => (
                <Menu
                  visible={menuFor === item.id}
                  onDismiss={() => setMenuFor(null)}
                  anchor={<Appbar.Action icon="dots-vertical" onPress={() => setMenuFor(item.id)} testID={`org-more-${item.name}`} accessibilityLabel={`More actions for ${item.name}`} />}>
                  <Menu.Item leadingIcon="pencil-outline" title="Rename / color" testID="org-rename" onPress={() => { setMenuFor(null); setForm({mode: 'rename', item}); }} />
                  <Menu.Item leadingIcon="delete-outline" title="Delete" testID="org-delete" onPress={() => { setMenuFor(null); setConfirm(item); }} />
                </Menu>
              )}
            />
          )}
        />
      )}
      <FAB icon="plus" style={styles.fab} onPress={() => setForm({mode: 'create'})} testID="fab-new-org" />

      <OrgFormDialog visible={!!form} title={form?.mode === 'rename' ? `Edit ${noun}` : `New ${noun}`} initial={form?.item ?? null} onDismiss={() => setForm(null)} onSubmit={submit} />
      <Portal>
        <Dialog visible={!!confirm} onDismiss={busy ? undefined : () => setConfirm(null)}>
          <Dialog.Title>Delete "{confirm?.name}"?</Dialog.Title>
          <Dialog.Content>
            <Text>
              Your notes, tasks{isFolders ? ' and checklists' : ''} are NOT deleted. They stay in your account and simply no longer belong to this {noun}.
            </Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirm(null)} disabled={busy}>Cancel</Button>
            <Button textColor={theme.colors.error} onPress={remove} loading={busy} disabled={busy} testID="org-confirm-delete">Delete {noun}</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!toast} onDismiss={() => setToast('')} duration={6000} action={{label: 'OK', onPress: () => setToast('')}}>{toast}</Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  tabs: {marginHorizontal: 16, marginVertical: 8},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  msg: {marginVertical: 12, textAlign: 'center'},
  fab: {position: 'absolute', right: 16, bottom: 24},
});
