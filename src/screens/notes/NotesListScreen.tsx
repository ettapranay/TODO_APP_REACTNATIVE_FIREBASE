import React, {useCallback, useState} from 'react';
import {ActivityIndicator, RefreshControl, SectionList, StyleSheet, useWindowDimensions, View} from 'react-native';
import {chunk, noteColumns} from '../../utils/layout';
import {Appbar, Button, Dialog, FAB, Menu, Portal, Snackbar, Text, useTheme} from 'react-native-paper';
import {useNoteList, type NoteView} from '../../hooks/useNoteList';
import {OrgPickerDialog} from '../../components/OrgDialogs';
import {useOrganization} from '../../hooks/useOrganization';
import {foldersService, nameOf} from '../../services/organization/organizationService';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {ConflictError, type SortField} from '../../models/common';
import type {Note} from '../../models/note';
import {NoteCard} from '../../components/NoteCard';
import {ColorPickerDialog, NoteActionsDialog, TagsDialog, type NoteAction} from '../../components/NoteDialogs';
import {notesService} from '../../services/notes/notesService';
import {useNotesStore} from '../../store/notesStore';
import {useSettingsStore} from '../../store/settingsStore';
import {friendlyError} from '../../utils/firebaseErrors';

type Props = NativeStackScreenProps<MainStackParamList, 'Notes'>;
const SORTS: {key: SortField; label: string}[] = [
  {key: 'updatedAt', label: 'Modified date'},
  {key: 'createdAt', label: 'Created date'},
  {key: 'title', label: 'Alphabetical (A-Z)'},
];

const TITLES: Record<NoteView, string> = {all: 'All notes', archive: 'Archive', trash: 'Trash'};
const EMPTY: Record<NoteView, {icon: string; title: string; hint: string}> = {
  all: {icon: 'note-text-outline', title: 'No notes yet', hint: 'Tap + to write your first note.'},
  archive: {icon: 'archive-outline', title: 'Nothing archived', hint: 'Archived notes show up here.'},
  trash: {icon: 'delete-outline', title: 'Trash is empty', hint: 'Deleted notes stay here until you remove them for good.'},
};

export function NotesListScreen({navigation, route}: Props) {
  const theme = useTheme();
  const view: NoteView = route.params?.view ?? 'all';
  const {pinned, items, loaded, refreshing, loadingMore, error, refresh, loadMore} = useNoteList(view);
  const {width} = useWindowDimensions();
  const layout = useSettingsStore(s => s.notesLayout);
  const setLayout = useSettingsStore(s => s.setNotesLayout);
  const cols = noteColumns(width, layout);
  const sort = useNotesStore(s => s.sort);
  const setSort = useNotesStore(s => s.setSort);
  const setDefaultSort = useSettingsStore(s => s.setDefaultSort);
  const [target, setTarget] = useState<Note | null>(null);
  const [dlg, setDlg] = useState<'actions' | 'color' | 'tags' | 'forever' | 'folder' | null>(null);
  const org = useOrganization();
  const [sortMenu, setSortMenu] = useState(false);
  const [toast, setToast] = useState<{text: string; undo?: () => Promise<void>} | null>(null);

  useFocusEffect(
    useCallback(() => {
      const st = useNotesStore.getState();
      const wanted = useSettingsStore.getState().defaultSort;
      if (!st.loaded && st.sort !== wanted) useNotesStore.setState({sort: wanted});
      refresh();
    }, [refresh]),
  );

  useOnRemoteChange(() => refresh());

  // Trashed notes cannot be edited: tapping opens the actions (restore / delete forever) instead of the editor.
  const longPress = (n: Note) => {
    setTarget(n);
    setDlg('actions');
  };
  const open = (n: Note) => (view === 'trash' ? longPress(n) : navigation.navigate('NoteEditor', {noteId: n.id}));

  const guard = async (fn: () => Promise<unknown>, after?: {text: string; undo?: () => Promise<void>}) => {
    try {
      await fn();
      if (after) setToast(after);
    } catch (e) {
      setToast({text: e instanceof ConflictError ? 'This note changed elsewhere. List refreshed.' : friendlyError(e)});
    }
    await refresh();
  };

  const onAction = (a: NoteAction) => {
    const n = target;
    if (!n) return;
    switch (a) {
      case 'pin':
        return guard(() => notesService.setPinned(n, !n.isPinned));
      case 'archive':
        return guard(() => notesService.archive(n), {text: 'Archived', undo: async () => void (await notesService.unarchive({...n, version: n.version + 1}))});
      case 'duplicate':
        return guard(() => notesService.duplicate(n), {text: 'Note duplicated'});
      case 'share':
        return guard(() => notesService.share(n));
      case 'exportMarkdown':
        return guard(() => notesService.exportMarkdown(n));
      case 'exportPdf':
        return guard(() => notesService.exportPdf(n));
      case 'delete':
        return guard(() => notesService.moveToTrash(n), {text: 'Moved to trash', undo: async () => void (await notesService.restore({...n, version: n.version + 1}))});
      case 'unarchive':
        return guard(() => notesService.unarchive(n), {text: 'Moved back to notes'});
      case 'restore':
        return guard(() => notesService.restore(n), {text: 'Note restored'});
      case 'deleteForever':
        return setDlg('forever');
      case 'folder':
        return setDlg('folder');
      case 'color':
        return setDlg('color');
      case 'tags':
        return setDlg('tags');
      default:
        return;
    }
  };

  // Notes are laid out in rows of `cols` cards (1 on a phone in portrait, more in grid mode or on a wide screen).
  const sections = [
    ...(pinned.length ? [{title: 'Pinned', data: chunk(pinned, cols)}] : []),
    ...(items.length ? [{title: pinned.length ? 'Others' : '', data: chunk(items, cols)}] : []),
  ];

  const header = (
    <Appbar.Header>
      <Appbar.BackAction onPress={() => navigation.goBack()} />
      <Appbar.Content title={TITLES[view]} />
      <Appbar.Action
        icon={layout === 'grid' ? 'view-agenda-outline' : 'view-grid-outline'}
        onPress={() => setLayout(layout === 'grid' ? 'list' : 'grid')}
        testID="layout-toggle"
        accessibilityLabel={layout === 'grid' ? 'Show as list' : 'Show as grid'}
      />
      {view === 'all' && <Menu
        visible={sortMenu}
        onDismiss={() => setSortMenu(false)}
        anchor={<Appbar.Action icon="sort" onPress={() => setSortMenu(true)} testID="sort-menu" accessibilityLabel="Sort notes" />}>
        {SORTS.map(s => (
          <Menu.Item
            key={s.key}
            title={s.label}
            leadingIcon={sort === s.key ? 'check' : undefined}
            testID={`sort-${s.key}`}
            onPress={() => {
              setSortMenu(false);
              setDefaultSort(s.key);
              setSort(s.key);
            }}
          />
        ))}
      </Menu>}
    </Appbar.Header>
  );

  let body: React.ReactNode;
  if (!loaded) {
    body = <ActivityIndicator style={styles.center} />;
  } else if (error && !sections.length) {
    body = (
      <View style={styles.center}>
        <MaterialDesignIcons name="alert-circle-outline" size={48} color={theme.colors.error} />
        <Text style={styles.msg}>{error}</Text>
        <Button mode="contained" onPress={refresh}>Retry</Button>
      </View>
    );
  } else if (!sections.length) {
    body = (
      <View style={styles.center}>
        <MaterialDesignIcons name={EMPTY[view].icon as never} size={64} color={theme.colors.outline} />
        <Text variant="titleMedium" style={styles.msg} testID="empty-title">{EMPTY[view].title}</Text>
        <Text style={{color: theme.colors.onSurfaceVariant, marginBottom: 16, textAlign: 'center'}}>{EMPTY[view].hint}</Text>
        {view === 'all' && <Button mode="contained" onPress={() => navigation.navigate('NoteEditor')} testID="empty-create">Create note</Button>}
      </View>
    );
  } else {
    body = (
      <SectionList
        sections={sections}
        keyExtractor={row => row[0].id}
        renderItem={({item: row}) =>
          cols === 1 ? (
            <NoteCard note={row[0]} onPress={open} onLongPress={longPress} />
          ) : (
            <View style={styles.row}>
              {row.map(n => (
                <NoteCard key={n.id} note={n} grid onPress={open} onLongPress={longPress} />
              ))}
              {Array.from({length: cols - row.length}).map((_, k) => (
                <View key={`pad${k}`} style={styles.padCell} />
              ))}
            </View>
          )
        }
        renderSectionHeader={({section}) =>
          section.title ? (
            <Text variant="labelLarge" style={[styles.section, {color: theme.colors.primary}]}>{section.title}</Text>
          ) : null
        }
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{paddingTop: 8, paddingBottom: 96}}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={loadingMore ? <ActivityIndicator style={{margin: 16}} /> : undefined}
      />
    );
  }

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      {header}
      {body}
      {view === 'all' && <FAB icon="plus" style={styles.fab} onPress={() => navigation.navigate('NoteEditor')} testID="fab-new-note" />}

      <Portal>
        <Dialog visible={dlg === 'forever'} onDismiss={() => setDlg(null)}>
          <Dialog.Title>Delete forever?</Dialog.Title>
          <Dialog.Content>
            <Text>"{target?.title || 'Untitled'}" will be permanently deleted. This cannot be undone.</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDlg(null)}>Cancel</Button>
            <Button
              textColor={theme.colors.error}
              testID="confirm-forever"
              onPress={() => {
                setDlg(null);
                if (target) guard(() => notesService.deleteForever(target), {text: 'Note deleted forever'});
              }}>
              Delete
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <NoteActionsDialog note={target} visible={dlg === 'actions'} onDismiss={() => setDlg(null)} onAction={onAction} />
      <OrgPickerDialog
        visible={dlg === 'folder'}
        title="Move to folder"
        noneLabel="No folder"
        items={org.folders}
        value={target?.folderId ?? null}
        onDismiss={() => setDlg(null)}
        onPick={id => target && guard(() => notesService.update(target.id, {folderId: id}, target.version), {text: id ? `Moved to "${nameOf(org.folders, id) ?? 'folder'}"` : 'Removed from folder'})}
        onCreate={async (name, c) => { const id = await foldersService.create({name, color: c}); await org.reload(); return id; }}
      />
      <ColorPickerDialog
        visible={dlg === 'color'}
        value={target?.color ?? 'default'}
        onDismiss={() => setDlg(null)}
        onPick={c => target && guard(() => notesService.update(target.id, {color: c}, target.version))}
      />
      <TagsDialog
        visible={dlg === 'tags'}
        tags={target?.tags ?? []}
        onDismiss={() => setDlg(null)}
        onSave={t => target && guard(() => notesService.update(target.id, {tags: t}, target.version))}
      />
      <Snackbar
        visible={!!toast}
        onDismiss={() => setToast(null)}
        duration={5000}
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
  section: {marginHorizontal: 20, marginTop: 12, marginBottom: 6},
  fab: {position: 'absolute', right: 16, bottom: 24},
  row: {flexDirection: 'row', alignItems: 'stretch', paddingHorizontal: 16, marginBottom: 10, gap: 10},
  padCell: {flex: 1},
});
