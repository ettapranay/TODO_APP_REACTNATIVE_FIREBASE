import React, {useCallback, useState} from 'react';
import {ActivityIndicator, FlatList, StyleSheet, View} from 'react-native';
import {Appbar, Button, Dialog, FAB, List, Menu, Portal, Snackbar, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {ConflictError} from '../../models/common';
import type {Project} from '../../models/project';
import {OrgFormDialog} from '../../components/OrgDialogs';
import {useOrganization} from '../../hooks/useOrganization';
import {projectsService} from '../../services/projects/projectsService';
import {orgColor} from '../../theme/noteColors';
import {friendlyError} from '../../utils/firebaseErrors';

type Props = NativeStackScreenProps<MainStackParamList, 'Projects'>;

export function ProjectsListScreen({navigation}: Props) {
  const theme = useTheme();
  const {projects, loaded, reload} = useOrganization();
  const [form, setForm] = useState<{mode: 'create' | 'rename'; item?: Project} | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Project | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  useFocusEffect(useCallback(() => void reload(), [reload]));
  useOnRemoteChange(() => void reload());

  const submit = async (name: string, color: string) => {
    if (form?.mode === 'rename' && form.item) await projectsService.update(form.item, {name, color});
    else await projectsService.create({name, color});
    await reload();
  };

  const remove = async () => {
    const item = confirm;
    if (!item) return;
    setBusy(true);
    try {
      const moved = await projectsService.remove(item);
      setToast(`Project "${item.name}" deleted. ${moved} task${moved === 1 ? '' : 's'} kept (now without a project).`);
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
        <Appbar.Content title="Projects" />
        <Appbar.Action icon="view-column-outline" onPress={() => navigation.navigate('Board')} testID="projects-open-board" accessibilityLabel="Board" />
      </Appbar.Header>
      {!loaded ? (
        <ActivityIndicator style={styles.center} />
      ) : projects.length === 0 ? (
        <View style={styles.center}>
          <MaterialDesignIcons name="view-column-outline" size={64} color={theme.colors.outline} />
          <Text variant="titleMedium" style={styles.msg} testID="empty-title">No projects yet</Text>
          <Text style={{color: theme.colors.onSurfaceVariant, textAlign: 'center', marginBottom: 16}}>Projects group related tasks and give you a Kanban board.</Text>
          <Button mode="contained" onPress={() => setForm({mode: 'create'})} testID="empty-create">Create project</Button>
        </View>
      ) : (
        <FlatList
          data={projects}
          keyExtractor={i => i.id}
          contentContainerStyle={{paddingBottom: 96}}
          renderItem={({item}) => (
            <List.Item
              title={item.name}
              testID={`project-${item.name}`}
              left={p => <List.Icon {...p} icon="view-column-outline" color={orgColor(item.color)} />}
              onPress={() => navigation.navigate('CollectionDetail', {kind: 'project', id: item.id})}
              right={() => (
                <Menu
                  visible={menuFor === item.id}
                  onDismiss={() => setMenuFor(null)}
                  anchor={<Appbar.Action icon="dots-vertical" onPress={() => setMenuFor(item.id)} testID={`project-more-${item.name}`} accessibilityLabel={`More actions for ${item.name}`} />}>
                  <Menu.Item leadingIcon="pencil-outline" title="Rename / color" testID="project-rename" onPress={() => { setMenuFor(null); setForm({mode: 'rename', item}); }} />
                  <Menu.Item leadingIcon="delete-outline" title="Delete" testID="project-delete" onPress={() => { setMenuFor(null); setConfirm(item); }} />
                </Menu>
              )}
            />
          )}
        />
      )}
      <FAB icon="plus" style={styles.fab} onPress={() => setForm({mode: 'create'})} testID="fab-new-project" />

      <OrgFormDialog visible={!!form} title={form?.mode === 'rename' ? 'Edit project' : 'New project'} initial={form?.item ?? null} onDismiss={() => setForm(null)} onSubmit={submit} />
      <Portal>
        <Dialog visible={!!confirm} onDismiss={busy ? undefined : () => setConfirm(null)}>
          <Dialog.Title>Delete "{confirm?.name}"?</Dialog.Title>
          <Dialog.Content><Text>Its tasks are NOT deleted. They stay in your account and simply no longer belong to this project.</Text></Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setConfirm(null)} disabled={busy}>Cancel</Button>
            <Button textColor={theme.colors.error} onPress={remove} loading={busy} disabled={busy} testID="project-confirm-delete">Delete project</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!toast} onDismiss={() => setToast('')} duration={6000} action={{label: 'OK', onPress: () => setToast('')}}>{toast}</Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  msg: {marginVertical: 12, textAlign: 'center'},
  fab: {position: 'absolute', right: 16, bottom: 24},
});
