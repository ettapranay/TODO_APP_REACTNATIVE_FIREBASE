import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, AppState, FlatList, Pressable, StyleSheet, TextInput, View} from 'react-native';
import {Appbar, Button, Chip, Dialog, Menu, Portal, ProgressBar, Snackbar, Text, useTheme} from 'react-native-paper';
import {OrgPickerDialog} from '../../components/OrgDialogs';
import {useOrganization} from '../../hooks/useOrganization';
import {foldersService, nameOf} from '../../services/organization/organizationService';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {ConflictError} from '../../models/common';
import type {Checklist, ChecklistInput, ChecklistItem} from '../../models/organization';
import {checklistsService} from '../../services/checklists/checklistsService';
import {useKeyboardHeight} from '../../hooks/useKeyboardHeight';
import {useSettingsStore} from '../../store/settingsStore';
import {addItem, displayItems, editItem, moveItem, progress, removeItem, setAllDone, toggleItem, withoutBlankItems} from '../../utils/checklist';
import {friendlyError} from '../../utils/firebaseErrors';
import {newId} from '../../utils/id';

type Props = NativeStackScreenProps<MainStackParamList, 'ChecklistEditor'>;
type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
type Draft = {title: string; description: string; items: ChecklistItem[]; moveCompleted: boolean};

export function ChecklistEditorScreen({route, navigation}: Props) {
  const checklistId = route.params?.checklistId;
  const theme = useTheme();
  const [checklist, setChecklist] = useState<Checklist | null>(null);
  const [loading, setLoading] = useState(!!checklistId);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!checklistId) return;
    setLoading(true);
    setError('');
    try {
      const c = await checklistsService.get(checklistId);
      if (!c) setError('This checklist no longer exists.');
      setChecklist(c);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [checklistId]);
  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <View style={[styles.center, {backgroundColor: theme.colors.background}]}><ActivityIndicator /></View>;
  if (error || (checklistId && !checklist)) {
    return (
      <View style={[styles.center, {backgroundColor: theme.colors.background}]}>
        <Text style={{marginBottom: 12}}>{error || 'Checklist not found'}</Text>
        <Button mode="contained" onPress={checklistId ? load : () => navigation.goBack()}>{checklistId ? 'Retry' : 'Close'}</Button>
        <Button onPress={() => navigation.goBack()}>Back</Button>
      </View>
    );
  }
  return <EditorBody initial={checklist} navigation={navigation} />;
}

function EditorBody({initial, navigation}: {initial: Checklist | null; navigation: Props['navigation']}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const defaultMoveCompleted = useSettingsStore(s => s.moveCompletedChecklistItems);

  const idRef = useRef<string | null>(initial?.id ?? null);
  const versionRef = useRef(initial?.version ?? 0);
  const folderRef = useRef(initial?.folderId ?? null);
  const [folderId, setFolderIdState] = useState<string | null>(initial?.folderId ?? null);
  const org = useOrganization();
  const noteRef = useRef(initial?.noteId ?? null);
  const initialDraft: Draft = {
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    items: initial?.items ?? [],
    moveCompleted: initial?.moveCompleted ?? defaultMoveCompleted,
  };
  const [draft, setDraftState] = useState<Draft>(initialDraft);
  const draftRef = useRef<Draft>(initialDraft);
  const [newText, setNewText] = useState('');
  const [reorder, setReorder] = useState(false);
  const [menu, setMenu] = useState(false);
  const [dlg, setDlg] = useState<'trash' | 'clear' | 'folder' | null>(null);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [banner, setBanner] = useState('');
  const addRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRef = useRef(false);
  const pendingRef = useRef(false);
  const dirtyRef = useRef(false);
  const leavingRef = useRef(false);
  const lastSavedKey = useRef('');

  const snapshot = (): ChecklistInput => ({
    title: draftRef.current.title,
    description: draftRef.current.description,
    items: withoutBlankItems(draftRef.current.items),
    moveCompleted: draftRef.current.moveCompleted,
    noteId: noteRef.current,
    folderId: folderRef.current,
  });
  const isEmpty = (s: ChecklistInput) => !(s.title ?? '').trim() && !(s.description ?? '').trim() && !(s.items ?? []).length;

  const persist = useCallback(async () => {
    if (savingRef.current) {
      pendingRef.current = true;
      return;
    }
    savingRef.current = true;
    setStatus('saving');
    try {
      do {
        pendingRef.current = false;
        const snap = snapshot();
        const key = JSON.stringify(snap);
        if (key === lastSavedKey.current) continue;
        try {
          if (!idRef.current) {
            if (isEmpty(snap)) continue; // never create blank checklists
            idRef.current = await checklistsService.create(snap);
            versionRef.current = 1;
          } else {
            await checklistsService.update(idRef.current, snap, versionRef.current);
            versionRef.current += 1;
          }
        } catch (e) {
          if (!(e instanceof ConflictError)) throw e;
          // Changed elsewhere: never overwrite, never lose the user's items; keep editing a separate copy.
          idRef.current = await checklistsService.create({...snap, title: `${snap.title || 'Untitled checklist'} (conflict copy)`});
          versionRef.current = 1;
          setBanner('This checklist was changed elsewhere. Your edits were saved as a copy.');
        }
        lastSavedKey.current = key;
        dirtyRef.current = false;
      } while (pendingRef.current);
      setStatus('saved');
    } catch (e) {
      setStatus('error');
      setBanner(`Could not save: ${friendlyError(e)}`);
    } finally {
      savingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const schedule = useCallback(
    (delay = 700) => {
      dirtyRef.current = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(persist, delay);
    },
    [persist],
  );
  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (dirtyRef.current || pendingRef.current || savingRef.current) {
      await persist();
      while (savingRef.current) await new Promise<void>(r => setTimeout(() => r(), 50));
    }
  }, [persist]);

  useEffect(() => {
    const unsub = navigation.addListener('beforeRemove', e => {
      if (leavingRef.current || !(dirtyRef.current || savingRef.current)) return;
      e.preventDefault();
      leavingRef.current = true;
      flush().finally(() => navigation.dispatch(e.data.action));
    });
    const sub = AppState.addEventListener('change', s => {
      if (s !== 'active') flush();
    });
    return () => {
      unsub();
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [navigation, flush]);

  const update = (patch: Partial<Draft>, delay?: number) => {
    draftRef.current = {...draftRef.current, ...patch};
    setDraftState(draftRef.current);
    schedule(delay);
  };

  const setFolder = (id: string | null) => {
    folderRef.current = id;
    setFolderIdState(id);
    schedule(100);
  };

  const onAdd = () => {
    try {
      const next = addItem(draftRef.current.items, newText, newId());
      if (next !== draftRef.current.items) update({items: next}, 300);
      setNewText('');
      setTimeout(() => addRef.current?.focus(), 50); // keep typing the next item
    } catch (e) {
      setBanner((e as Error).message);
    }
  };

  // ---- actions that need a saved checklist ----
  const current = async (): Promise<Checklist | null> => {
    await flush();
    return idRef.current ? checklistsService.get(idRef.current) : null;
  };
  const leave = () => {
    leavingRef.current = true;
    navigation.goBack();
  };

  const convertToTask = async () => {
    try {
      await flush();
      await checklistsService.convertToTask({title: draft.title, description: draft.description, items: withoutBlankItems(draft.items), folderId: folderRef.current});
      setBanner('Task created from this checklist. The checklist was kept.');
    } catch (e) {
      setBanner(friendlyError(e));
    }
  };
  const duplicate = async () => {
    try {
      const c = await current();
      if (!c) return setBanner('Add something first.');
      await checklistsService.duplicate(c);
      leave();
    } catch (e) {
      setBanner(friendlyError(e));
    }
  };
  const trash = async () => {
    try {
      const c = await current();
      if (c) await checklistsService.moveToTrash(c);
      leave();
    } catch (e) {
      setBanner(friendlyError(e));
    }
  };

  const items = displayItems(draft.items, draft.moveCompleted);
  const p = progress(withoutBlankItems(draft.items));
  const statusText = status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : status === 'error' ? 'Not saved' : '';
  const bottomPad = keyboard > 0 ? keyboard : insets.bottom;
  const textColor = theme.colors.onSurface;

  const renderItem = ({item, index}: {item: ChecklistItem; index: number}) => (
    <View style={styles.itemRow} testID={`item-${index}`}>
      <Pressable onPress={() => update({items: toggleItem(draft.items, item.id)}, 300)} hitSlop={8} testID={`item-check-${index}`} accessibilityLabel={item.done ? 'Mark as not done' : 'Mark as done'}>
        <MaterialDesignIcons name={item.done ? 'checkbox-marked' : 'checkbox-blank-outline'} size={26} color={item.done ? theme.colors.primary : theme.colors.onSurfaceVariant} />
      </Pressable>
      <TextInput disableFullscreenUI
        value={item.text}
        onChangeText={t => update({items: editItem(draft.items, item.id, t)})}
        style={[styles.itemInput, {color: textColor}, item.done && styles.itemDone]}
        placeholder="Item"
        placeholderTextColor={theme.colors.outline}
        maxLength={500}
        multiline
        blurOnSubmit
        testID={`item-text-${index}`}
      />
      {reorder ? (
        <View style={styles.row}>
          <Pressable onPress={() => update({items: moveItem(draft.items, item.id, -1)}, 300)} hitSlop={6} disabled={draft.moveCompleted} testID={`item-up-${index}`} accessibilityLabel="Move up">
            <MaterialDesignIcons name="arrow-up" size={24} color={theme.colors.onSurfaceVariant} />
          </Pressable>
          <Pressable onPress={() => update({items: moveItem(draft.items, item.id, 1)}, 300)} hitSlop={6} disabled={draft.moveCompleted} testID={`item-down-${index}`} accessibilityLabel="Move down" style={{marginLeft: 12}}>
            <MaterialDesignIcons name="arrow-down" size={24} color={theme.colors.onSurfaceVariant} />
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={() => update({items: removeItem(draft.items, item.id)}, 300)} hitSlop={8} testID={`item-delete-${index}`} accessibilityLabel="Delete item">
          <MaterialDesignIcons name="close" size={22} color={theme.colors.onSurfaceVariant} />
        </Pressable>
      )}
    </View>
  );

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header statusBarHeight={insets.top}>
        <Appbar.BackAction onPress={() => navigation.goBack()} testID="cl-back" />
        <Appbar.Content title={statusText} titleStyle={styles.status} testID="cl-status" />
        <Appbar.Action icon={reorder ? 'check' : 'swap-vertical'} onPress={() => setReorder(r => !r)} testID="cl-reorder" accessibilityLabel="Reorder items" />
        <Menu visible={menu} onDismiss={() => setMenu(false)} anchor={<Appbar.Action icon="dots-vertical" onPress={() => setMenu(true)} testID="cl-more" accessibilityLabel="More actions" />}>
          <Menu.Item leadingIcon={draft.moveCompleted ? 'checkbox-marked-outline' : 'checkbox-blank-outline'} title="Move completed to bottom" testID="cl-move-completed"
            onPress={() => { setMenu(false); update({moveCompleted: !draft.moveCompleted}, 200); }} />
          <Menu.Item leadingIcon="check-all" title="Check all" onPress={() => { setMenu(false); update({items: setAllDone(draft.items, true)}, 200); }} />
          <Menu.Item leadingIcon="checkbox-blank-off-outline" title="Uncheck all" onPress={() => { setMenu(false); update({items: setAllDone(draft.items, false)}, 200); }} />
          <Menu.Item leadingIcon="playlist-remove" title="Clear completed" testID="cl-clear-completed" onPress={() => { setMenu(false); setDlg('clear'); }} />
          <Menu.Item leadingIcon="folder-outline" title="Move to folder…" testID="cl-folder" onPress={() => { setMenu(false); setDlg('folder'); }} />
          <Menu.Item leadingIcon="check-circle-outline" title="Convert to task" testID="cl-convert" onPress={() => { setMenu(false); convertToTask(); }} />
          <Menu.Item leadingIcon="content-copy" title="Duplicate" onPress={() => { setMenu(false); duplicate(); }} />
          <Menu.Item leadingIcon="delete-outline" title="Move to trash" testID="cl-trash" onPress={() => { setMenu(false); setDlg('trash'); }} />
        </Menu>
      </Appbar.Header>

      <View style={[styles.flex, {paddingBottom: bottomPad}]}>
        <FlatList
          data={items}
          keyExtractor={i => i.id}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{paddingBottom: 24}}
          ListHeaderComponent={
            <View>
              <TextInput disableFullscreenUI value={draft.title} onChangeText={t => update({title: t})} placeholder="Title" placeholderTextColor={theme.colors.outline}
                style={[styles.title, {color: textColor}]} maxLength={300} testID="cl-title" />
              <TextInput disableFullscreenUI value={draft.description} onChangeText={t => update({description: t})} placeholder="Description (optional)" placeholderTextColor={theme.colors.outline}
                style={[styles.desc, {color: theme.colors.onSurfaceVariant}]} multiline maxLength={2000} testID="cl-description" />
              {nameOf(org.folders, folderId) && (
                <View style={{paddingHorizontal: 16, paddingVertical: 4, flexDirection: 'row'}}>
                  <Chip compact icon="folder-outline" onPress={() => setDlg('folder')} testID="cl-folder-chip">{nameOf(org.folders, folderId)}</Chip>
                </View>
              )}
              <View style={styles.progressBox}>
                <Text variant="labelLarge" style={{color: theme.colors.primary}} testID="cl-progress">
                  {p.total === 0 ? 'No items yet' : `${p.done}/${p.total} completed · ${p.percent}%`}
                </Text>
                {p.total > 0 && <ProgressBar progress={p.done / p.total} style={styles.bar} />}
                {reorder && draft.moveCompleted && (
                  <Text variant="labelSmall" style={{color: theme.colors.error, marginTop: 6}}>Turn off "Move completed to bottom" to reorder items.</Text>
                )}
              </View>
            </View>
          }
          ListFooterComponent={
            <View style={styles.itemRow}>
              <MaterialDesignIcons name="plus" size={26} color={theme.colors.onSurfaceVariant} />
              <TextInput disableFullscreenUI ref={addRef} value={newText} onChangeText={setNewText} onSubmitEditing={onAdd} blurOnSubmit={false} returnKeyType="next"
                placeholder="Add item" placeholderTextColor={theme.colors.outline} style={[styles.itemInput, {color: textColor}]} maxLength={500} testID="cl-add-input" />
              <Pressable onPress={onAdd} hitSlop={8} disabled={!newText.trim()} testID="cl-add-button" accessibilityLabel="Add item">
                <MaterialDesignIcons name="check" size={24} color={newText.trim() ? theme.colors.primary : theme.colors.outline} />
              </Pressable>
            </View>
          }
        />
      </View>

      <OrgPickerDialog visible={dlg === 'folder'} title="Move to folder" noneLabel="No folder" items={org.folders} value={folderId} onDismiss={() => setDlg(null)} onPick={setFolder}
        onCreate={async (name, c) => { const id = await foldersService.create({name, color: c}); await org.reload(); return id; }} />
      <Portal>
        <Dialog visible={dlg === 'trash'} onDismiss={() => setDlg(null)}>
          <Dialog.Title>Move to trash?</Dialog.Title>
          <Dialog.Content><Text>You can restore it from the trash later.</Text></Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDlg(null)}>Cancel</Button>
            <Button onPress={() => { setDlg(null); trash(); }} testID="cl-confirm-trash">Move</Button>
          </Dialog.Actions>
        </Dialog>
        <Dialog visible={dlg === 'clear'} onDismiss={() => setDlg(null)}>
          <Dialog.Title>Clear completed items?</Dialog.Title>
          <Dialog.Content><Text>{draft.items.filter(i => i.done).length} completed item(s) will be removed from this checklist.</Text></Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDlg(null)}>Cancel</Button>
            <Button onPress={() => { setDlg(null); update({items: draft.items.filter(i => !i.done).map((x, i) => ({...x, order: i}))}, 200); }} testID="cl-confirm-clear">Clear</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!banner} onDismiss={() => setBanner('')} duration={5000} action={{label: 'OK', onPress: () => setBanner('')}}>{banner}</Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  status: {fontSize: 13, opacity: 0.7},
  title: {fontSize: 24, fontWeight: '600', paddingHorizontal: 16, paddingVertical: 8},
  desc: {fontSize: 15, paddingHorizontal: 16, paddingVertical: 4},
  progressBox: {paddingHorizontal: 16, paddingVertical: 12},
  bar: {marginTop: 8, height: 8, borderRadius: 4},
  row: {flexDirection: 'row', alignItems: 'center'},
  itemRow: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 4, minHeight: 48},
  itemInput: {flex: 1, fontSize: 16, marginHorizontal: 12, paddingVertical: 6},
  itemDone: {textDecorationLine: 'line-through', opacity: 0.55},
});
