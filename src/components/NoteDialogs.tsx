import React, {useEffect, useState} from 'react';
import {Pressable, StyleSheet, View} from 'react-native';
import {Button, Chip, Dialog, HelperText, List, Portal, TextInput, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import type {Note} from '../models/note';
import {NOTE_COLORS, noteBackground} from '../theme/noteColors';
import {normalizeTags} from '../repositories/payloads';

export type NoteAction = 'folder' | 'pin' | 'archive' | 'unarchive' | 'duplicate' | 'share' | 'exportMarkdown' | 'exportPdf' | 'color' | 'tags' | 'delete' | 'restore' | 'deleteForever';

/** Bottom-of-screen action list for a note (long-press on a card). */
export function NoteActionsDialog({note, visible, onDismiss, onAction}: {note: Note | null; visible: boolean; onDismiss: () => void; onAction: (a: NoteAction) => void}) {
  if (!note) return null;
  const item = (action: NoteAction, title: string, icon: string) => (
    <List.Item
      key={action}
      title={title}
      left={p => <List.Icon {...p} icon={icon} />}
      onPress={() => {
        onDismiss();
        onAction(action);
      }}
      testID={`action-${action}`}
    />
  );
  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onDismiss}>
        <Dialog.Title numberOfLines={1}>{note.title || 'Untitled'}</Dialog.Title>
        <Dialog.Content style={{paddingHorizontal: 0}}>
          {note.isDeleted ? (
            <>
              {item('restore', 'Restore', 'restore')}
              {item('deleteForever', 'Delete forever', 'delete-forever-outline')}
            </>
          ) : (
            <>
              {item('pin', note.isPinned ? 'Unpin' : 'Pin', note.isPinned ? 'pin-off-outline' : 'pin-outline')}
              {item('folder', 'Move to folder', 'folder-outline')}
              {item('color', 'Change color', 'palette-outline')}
              {item('tags', 'Edit tags', 'tag-outline')}
              {item('duplicate', 'Duplicate', 'content-copy')}
              {item('share', 'Share', 'share-variant-outline')}
              {item('exportMarkdown', 'Export as Markdown', 'language-markdown-outline')}
              {item('exportPdf', 'Export as PDF', 'file-pdf-box')}
              {item(note.isArchived ? 'unarchive' : 'archive', note.isArchived ? 'Unarchive' : 'Archive', note.isArchived ? 'archive-arrow-up-outline' : 'archive-arrow-down-outline')}
              {item('delete', 'Move to trash', 'delete-outline')}
            </>
          )}
        </Dialog.Content>
      </Dialog>
    </Portal>
  );
}

export function ColorPickerDialog({visible, value, onDismiss, onPick}: {visible: boolean; value: string; onDismiss: () => void; onPick: (key: string) => void}) {
  const theme = useTheme();
  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onDismiss}>
        <Dialog.Title>Note color</Dialog.Title>
        <Dialog.Content>
          <View style={styles.swatches}>
            {NOTE_COLORS.map(c => (
              <Pressable
                key={c.key}
                accessibilityLabel={c.label}
                testID={`color-${c.key}`}
                onPress={() => {
                  onPick(c.key);
                  onDismiss();
                }}
                style={[styles.swatch, {backgroundColor: noteBackground(c.key, theme.dark, theme.colors.surfaceVariant), borderColor: value === c.key ? theme.colors.primary : theme.colors.outlineVariant, borderWidth: value === c.key ? 3 : 1}]}>
                {value === c.key && <MaterialDesignIcons name="check" size={20} color={theme.colors.primary} />}
              </Pressable>
            ))}
          </View>
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onDismiss}>Close</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

export function TagsDialog({visible, tags, onDismiss, onSave}: {visible: boolean; tags: string[]; onDismiss: () => void; onSave: (tags: string[]) => void}) {
  const [draft, setDraft] = useState<string[]>(tags);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (visible) {
      setDraft(tags);
      setInput('');
      setError('');
    }
  }, [visible, tags]);

  const add = () => {
    const t = input.trim();
    if (!t) return;
    try {
      setDraft(normalizeTags([...draft, t]));
      setInput('');
      setError('');
    } catch (e) {
      setError((e as Error).message.replace('Invalid data: ', ''));
    }
  };

  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onDismiss}>
        <Dialog.Title>Tags</Dialog.Title>
        <Dialog.Content>
          <TextInput disableFullscreenUI mode="outlined" label="Add a tag" value={input} onChangeText={setInput} onSubmitEditing={add} returnKeyType="done" autoCapitalize="none" right={<TextInput.Icon icon="plus" onPress={add} />} testID="tag-input" />
          <HelperText type="error" visible={!!error}>{error}</HelperText>
          <View style={styles.chips}>
            {draft.map(t => (
              <Chip key={t} onClose={() => setDraft(draft.filter(x => x !== t))} style={styles.tagChip}>
                {t}
              </Chip>
            ))}
          </View>
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onDismiss}>Cancel</Button>
          <Button
            onPress={() => {
              onSave(draft);
              onDismiss();
            }}
            testID="tags-save">
            Save
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  swatches: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center'},
  swatch: {width: 44, height: 44, borderRadius: 22, margin: 6, alignItems: 'center', justifyContent: 'center'},
  chips: {flexDirection: 'row', flexWrap: 'wrap'},
  tagChip: {marginRight: 6, marginBottom: 6},
});
