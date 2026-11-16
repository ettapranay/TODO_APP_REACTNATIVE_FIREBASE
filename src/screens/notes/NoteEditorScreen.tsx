import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, AppState, StyleSheet, TextInput, useWindowDimensions, View} from 'react-native';
import {useKeyboardHeight} from '../../hooks/useKeyboardHeight';
import {Appbar, Button, Chip, Dialog, Menu, Portal, Snackbar, Text, useTheme} from 'react-native-paper';
import {OrgPickerDialog} from '../../components/OrgDialogs';
import {useOrganization} from '../../hooks/useOrganization';
import {categoriesService, foldersService, nameOf} from '../../services/organization/organizationService';
import {RichText, useBridgeState, useEditorBridge} from '@10play/tentap-editor';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {ConflictError} from '../../models/common';
import type {ContentFormat, Note, NoteInput} from '../../models/note';
import {notesService} from '../../services/notes/notesService';
import {noteEditorBridges} from '../../editor/bridges';
import {editorHtml} from '../../editor/editorHtml';
import {EditorToolbar, type RichEditor, type ToolbarState} from '../../components/EditorToolbar';
import {ColorPickerDialog, TagsDialog} from '../../components/NoteDialogs';
import {noteBackground} from '../../theme/noteColors';
import {docToPlainText, EMPTY_DOC, isDocEmpty, parseDoc, plainToDoc} from '../../utils/richText';
import {friendlyError} from '../../utils/firebaseErrors';
import {useSettingsStore} from '../../store/settingsStore';

type Props = NativeStackScreenProps<MainStackParamList, 'NoteEditor'>;
type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export function NoteEditorScreen({route, navigation}: Props) {
  const noteId = route.params?.noteId;
  const theme = useTheme();
  const [note, setNote] = useState<Note | null>(null);
  const [loading, setLoading] = useState(!!noteId);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!noteId) return;
    setLoading(true);
    setError('');
    try {
      const n = await notesService.get(noteId);
      if (!n) setError('This note no longer exists.');
      setNote(n);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [noteId]);
  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <View style={[styles.center, {backgroundColor: theme.colors.background}]}>
        <ActivityIndicator />
      </View>
    );
  }
  if (error || (noteId && !note)) {
    return (
      <View style={[styles.center, {backgroundColor: theme.colors.background}]}>
        <Text style={{marginBottom: 12}}>{error || 'Note not found'}</Text>
        <Button mode="contained" onPress={noteId ? load : () => navigation.goBack()}>
          {noteId ? 'Retry' : 'Close'}
        </Button>
        <Button onPress={() => navigation.goBack()}>Back</Button>
      </View>
    );
  }
  return <EditorBody initial={note} navigation={navigation} />;
}

function EditorBody({initial, navigation}: {initial: Note | null; navigation: Props['navigation']}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const defaultColor = useSettingsStore(s => s.defaultNoteColor);

  // ---- note state (mirrored in refs so the async save always sees the latest values) ----
  const idRef = useRef<string | null>(initial?.id ?? null);
  const versionRef = useRef(initial?.version ?? 0);
  const [title, setTitleState] = useState(initial?.title ?? '');
  const [format, setFormatState] = useState<ContentFormat>(initial?.contentFormat === 'plain' ? 'plain' : 'richtext');
  const [plain, setPlainState] = useState(initial?.contentFormat === 'plain' ? initial.content : '');
  const [color, setColorState] = useState(initial?.color ?? defaultColor);
  const [tags, setTagsState] = useState<string[]>(initial?.tags ?? []);
  const [pinned, setPinnedState] = useState(initial?.isPinned ?? false);
  const titleRef = useRef(title);
  const formatRef = useRef(format);
  const plainRef = useRef(plain);
  const colorRef = useRef(color);
  const tagsRef = useRef(tags);
  const pinnedRef = useRef(pinned);
  const archivedRef = useRef(initial?.isArchived ?? false);
  const folderRef = useRef(initial?.folderId ?? null);
  const categoryRef = useRef(initial?.categoryId ?? null);
  const [folderId, setFolderIdState] = useState<string | null>(initial?.folderId ?? null);
  const [categoryId, setCategoryIdState] = useState<string | null>(initial?.categoryId ?? null);
  const org = useOrganization();

  // Edge-to-edge: lift the editor + toolbar above the keyboard ourselves; when the keyboard is closed keep the toolbar
  // above the system gesture bar.
  const keyboardHeight = useKeyboardHeight();
  const bottomPad = keyboardHeight > 0 ? keyboardHeight : insets.bottom;
  // Landscape phone with the keyboard open: almost no height is left, so the app bar steps aside to leave room for the text.
  const {height: windowHeight} = useWindowDimensions();
  const compact = keyboardHeight > 0 && windowHeight - keyboardHeight < 300;

  const [status, setStatus] = useState<SaveStatus>('idle');
  const [banner, setBanner] = useState('');
  const [menu, setMenu] = useState(false);
  const [dlg, setDlg] = useState<'color' | 'tags' | 'toPlain' | 'trash' | 'folder' | 'category' | null>(null);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRef = useRef(false);
  const pendingRef = useRef(false);
  const lastSavedKey = useRef<string>('');
  const dirtyRef = useRef(false);
  const leavingRef = useRef(false);

  const editor = useEditorBridge({
    autofocus: !initial,
    avoidIosKeyboard: true,
    bridgeExtensions: noteEditorBridges,
    customSource: editorHtml,
    initialContent: initial?.contentFormat === 'richtext' ? parseDoc(initial.content) : EMPTY_DOC,
    onChange: () => schedule(),
  }) as RichEditor;
  const editorState = useBridgeState(editor) as ToolbarState;
  const editorReady = Object.keys(editorState).length > 0;

  const bg = noteBackground(color, theme.dark, theme.colors.background);
  const textColor = theme.colors.onSurface;

  // Theme the WebView content (background + text colour follow note colour and light/dark).
  useEffect(() => {
    if (!editorReady) return;
    editor.injectCSS(
      `html,body{background:${bg} !important;min-height:100vh;} .ProseMirror,.ProseMirror:focus{outline:none !important;border:none !important;box-shadow:none !important;color:${textColor};caret-color:${textColor};padding:8px 16px;min-height:calc(100vh - 16px);} .ProseMirror p.is-editor-empty:first-child::before{color:${theme.colors.outline};} .ProseMirror mark{color:#111111 !important;border-radius:2px;}`,
      'note-theme',
    );
  }, [editor, editorReady, bg, textColor, theme.colors.outline]);

  // ---- persistence ----
  const buildSnapshot = useCallback(async (): Promise<NoteInput> => {
    const content = formatRef.current === 'richtext' ? JSON.stringify(await editor.getJSON()) : plainRef.current;
    return {
      title: titleRef.current,
      content,
      contentFormat: formatRef.current,
      color: colorRef.current,
      tags: tagsRef.current,
      isPinned: pinnedRef.current,
      isArchived: archivedRef.current,
      folderId: folderRef.current,
      categoryId: categoryRef.current,
    };
  }, [editor]);

  const isEmpty = (s: NoteInput) =>
    !(s.title ?? '').trim() && (s.contentFormat === 'richtext' ? isDocEmpty(parseDoc(s.content ?? '')) : !(s.content ?? '').trim());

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
        const snap = await buildSnapshot();
        const key = JSON.stringify(snap);
        if (key === lastSavedKey.current) continue;
        try {
          if (!idRef.current) {
            if (isEmpty(snap)) continue; // never create blank notes
            idRef.current = await notesService.create(snap);
            versionRef.current = 1;
          } else {
            await notesService.update(idRef.current, snap, versionRef.current);
            versionRef.current += 1;
          }
        } catch (e) {
          if (!(e instanceof ConflictError)) throw e;
          // Someone else changed this note since we loaded it. Never overwrite and never lose the user's text:
          // keep their version as a separate copy and keep editing that copy.
          idRef.current = await notesService.create({...snap, title: `${snap.title || 'Untitled'} (conflict copy)`});
          versionRef.current = 1;
          setBanner('This note was changed elsewhere. Your edits were saved as a copy.');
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
  }, [buildSnapshot]);

  const schedule = useCallback(
    (delay = 900) => {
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
      // wait for an in-flight save started earlier
      while (savingRef.current) await new Promise<void>(r => setTimeout(() => r(), 50));
    }
  }, [persist]);

  // Save when leaving the screen and when the app goes to the background.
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

  // ---- field setters ----
  const setTitle = (v: string) => {
    titleRef.current = v;
    setTitleState(v);
    schedule();
  };
  const setPlain = (v: string) => {
    plainRef.current = v;
    setPlainState(v);
    schedule();
  };
  const setColor = (v: string) => {
    colorRef.current = v;
    setColorState(v);
    schedule(100);
  };
  const setTags = (v: string[]) => {
    tagsRef.current = v;
    setTagsState(v);
    schedule(100);
  };
  const setFolder = (v: string | null) => {
    folderRef.current = v;
    setFolderIdState(v);
    schedule(100);
  };
  const setCategory = (v: string | null) => {
    categoryRef.current = v;
    setCategoryIdState(v);
    schedule(100);
  };
  const togglePin = () => {
    pinnedRef.current = !pinnedRef.current;
    setPinnedState(pinnedRef.current);
    schedule(100);
  };

  // ---- format conversion ----
  const convertToPlain = async () => {
    const text = docToPlainText(await editor.getJSON());
    formatRef.current = 'plain';
    setFormatState('plain');
    plainRef.current = text;
    setPlainState(text);
    schedule(100);
  };
  const convertToRich = () => {
    formatRef.current = 'richtext';
    setFormatState('richtext');
    editor.setContent(plainToDoc(plainRef.current));
    schedule(300);
  };

  // ---- actions that leave the screen ----
  const current = async (): Promise<Note | null> => {
    await flush();
    return idRef.current ? notesService.get(idRef.current) : null;
  };
  const withNote = async (fn: (n: Note) => Promise<unknown>, message: string) => {
    try {
      const n = await current();
      if (!n) {
        navigation.goBack();
        return;
      }
      await fn(n);
      leavingRef.current = true;
      navigation.goBack();
      void message;
    } catch (e) {
      setBanner(friendlyError(e));
    }
  };
  const share = async () => {
    const snap = await buildSnapshot();
    if (isEmpty(snap)) {
      setBanner('Nothing to share yet.');
      return;
    }
    try {
      await notesService.share({title: snap.title ?? '', content: snap.content ?? '', contentFormat: snap.contentFormat ?? 'plain'});
    } catch (e) {
      setBanner(friendlyError(e));
    }
  };

  const statusText = status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : status === 'error' ? 'Not saved' : '';

  return (
    <View style={[styles.flex, {backgroundColor: bg}]}>
      {!compact && <Appbar.Header style={{backgroundColor: bg}} statusBarHeight={insets.top}>
        <Appbar.BackAction onPress={() => navigation.goBack()} testID="editor-back" />
        <Appbar.Content title={statusText} titleStyle={styles.status} testID="save-status" />
        <Appbar.Action icon={pinned ? 'pin' : 'pin-outline'} onPress={togglePin} testID="editor-pin" accessibilityLabel={pinned ? "Unpin note" : "Pin note"} />
        <Appbar.Action icon="palette-outline" onPress={() => setDlg('color')} testID="editor-color" accessibilityLabel="Note colour" />
        <Appbar.Action icon="tag-outline" onPress={() => setDlg('tags')} testID="editor-tags" accessibilityLabel="Tags" />
        <Appbar.Action icon="share-variant-outline" onPress={share} testID="editor-share" accessibilityLabel="Share note" />
        <Menu visible={menu} onDismiss={() => setMenu(false)} anchor={<Appbar.Action icon="dots-vertical" onPress={() => setMenu(true)} testID="editor-more" accessibilityLabel="More actions" />}>
          <Menu.Item leadingIcon="folder-outline" title="Move to folder…" testID="editor-folder" onPress={() => { setMenu(false); setDlg('folder'); }} />
          <Menu.Item leadingIcon="shape-outline" title="Category…" testID="editor-category" onPress={() => { setMenu(false); setDlg('category'); }} />
          <Menu.Item
            leadingIcon="content-copy"
            title="Duplicate"
            onPress={() => {
              setMenu(false);
              withNote(n => notesService.duplicate(n), 'Duplicated');
            }}
          />
          <Menu.Item
            leadingIcon="archive-arrow-down-outline"
            title="Archive"
            onPress={() => {
              setMenu(false);
              withNote(n => notesService.archive(n), 'Archived');
            }}
          />
          {format === 'richtext' ? (
            <Menu.Item leadingIcon="format-text-variant-outline" title="Convert to plain text" onPress={() => { setMenu(false); setDlg('toPlain'); }} />
          ) : (
            <Menu.Item leadingIcon="format-text" title="Convert to rich text" onPress={() => { setMenu(false); convertToRich(); }} />
          )}
          <Menu.Item leadingIcon="delete-outline" title="Move to trash" onPress={() => { setMenu(false); setDlg('trash'); }} testID="editor-trash" />
        </Menu>
      </Appbar.Header>}

      <View style={[styles.flex, {paddingBottom: bottomPad, paddingTop: compact ? insets.top : 0}]}>
        <TextInput disableFullscreenUI
          value={title}
          onChangeText={setTitle}
          placeholder="Title"
          placeholderTextColor={theme.colors.outline}
          style={[styles.title, {color: textColor}]}
          maxLength={300}
          multiline={false}
          returnKeyType="next"
          testID="note-title"
        />
        {(nameOf(org.folders, folderId) || nameOf(org.categories, categoryId)) && (
          <View style={styles.orgRow}>
            {nameOf(org.folders, folderId) && <Chip compact icon="folder-outline" style={styles.orgChip} onPress={() => setDlg('folder')} testID="note-folder-chip">{nameOf(org.folders, folderId)}</Chip>}
            {nameOf(org.categories, categoryId) && <Chip compact icon="shape-outline" style={styles.orgChip} onPress={() => setDlg('category')} testID="note-category-chip">{nameOf(org.categories, categoryId)}</Chip>}
          </View>
        )}
        {!!tags.length && (
          <Text variant="labelMedium" style={[styles.tags, {color: theme.colors.primary}]} testID="note-tags-line">
            {tags.map(t => `#${t}`).join('  ')}
          </Text>
        )}
        <View style={styles.flex}>
          {format === 'richtext' ? (
            <RichText editor={editor} style={{backgroundColor: bg}} />
          ) : (
            <TextInput disableFullscreenUI
              value={plain}
              onChangeText={setPlain}
              placeholder="Start typing"
              placeholderTextColor={theme.colors.outline}
              multiline
              textAlignVertical="top"
              style={[styles.plain, {color: textColor}]}
              testID="note-plain"
            />
          )}
        </View>
        {format === 'richtext' && <EditorToolbar editor={editor} state={editorState} />}
      </View>

      <OrgPickerDialog visible={dlg === 'folder'} title="Move to folder" noneLabel="No folder" items={org.folders} value={folderId} onDismiss={() => setDlg(null)} onPick={setFolder}
        onCreate={async (name, c) => { const id = await foldersService.create({name, color: c}); await org.reload(); return id; }} />
      <OrgPickerDialog visible={dlg === 'category'} title="Category" noneLabel="No category" items={org.categories} value={categoryId} onDismiss={() => setDlg(null)} onPick={setCategory}
        onCreate={async (name, c) => { const id = await categoriesService.create({name, color: c}); await org.reload(); return id; }} />
      <ColorPickerDialog visible={dlg === 'color'} value={color} onDismiss={() => setDlg(null)} onPick={setColor} />
      <TagsDialog visible={dlg === 'tags'} tags={tags} onDismiss={() => setDlg(null)} onSave={setTags} />
      <Portal>
        <Dialog visible={dlg === 'toPlain'} onDismiss={() => setDlg(null)}>
          <Dialog.Title>Convert to plain text?</Dialog.Title>
          <Dialog.Content>
            <Text>Bold, colors, sizes, alignment and lists will be removed from this note.</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDlg(null)}>Cancel</Button>
            <Button onPress={() => { setDlg(null); convertToPlain(); }}>Convert</Button>
          </Dialog.Actions>
        </Dialog>
        <Dialog visible={dlg === 'trash'} onDismiss={() => setDlg(null)}>
          <Dialog.Title>Move to trash?</Dialog.Title>
          <Dialog.Content>
            <Text>You can restore it from the trash later.</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDlg(null)}>Cancel</Button>
            <Button onPress={() => { setDlg(null); withNote(n => notesService.moveToTrash(n), 'Moved to trash'); }} testID="confirm-trash">Move</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Snackbar visible={!!banner} onDismiss={() => setBanner('')} duration={5000} action={{label: 'OK', onPress: () => setBanner('')}}>
        {banner}
      </Snackbar>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  orgRow: {flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, paddingBottom: 4},
  orgChip: {marginRight: 8, marginBottom: 4},
  status: {fontSize: 13, opacity: 0.7},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24},
  title: {fontSize: 24, fontWeight: '600', paddingHorizontal: 16, paddingVertical: 8},
  tags: {paddingHorizontal: 16, paddingBottom: 4},
  plain: {flex: 1, fontSize: 16, paddingHorizontal: 16, paddingVertical: 8},
});
