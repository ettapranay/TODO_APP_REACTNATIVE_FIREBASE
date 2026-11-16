import React, {useEffect, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {Button, Dialog, HelperText, List, Portal, TextInput, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {ORG_COLORS, orgColor} from '../theme/noteColors';
import {friendlyError} from '../utils/firebaseErrors';

export interface OrgItem {
  id: string;
  name: string;
  color: string;
}

/** Name + colour form used to create or rename a folder / category. */
export function OrgFormDialog({visible, title, initial, onDismiss, onSubmit}: {visible: boolean; title: string; initial?: OrgItem | null; onDismiss: () => void; onSubmit: (name: string, color: string) => Promise<void>}) {
  const theme = useTheme();
  const [name, setName] = useState('');
  const [color, setColor] = useState(ORG_COLORS[0]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) {
      setName(initial?.name ?? '');
      setColor(orgColor(initial?.color));
      setError('');
      setBusy(false);
    }
  }, [visible, initial]);

  const submit = async () => {
    const n = name.trim();
    if (!n) return setError('Name is required');
    if (n.length > 100) return setError('At most 100 characters');
    setBusy(true);
    try {
      await onSubmit(n, color);
      onDismiss();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  };

  return (
    <Portal>
      <Dialog visible={visible} onDismiss={busy ? undefined : onDismiss}>
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Content>
          <TextInput disableFullscreenUI mode="outlined" label="Name" value={name} onChangeText={t => { setName(t); setError(''); }} autoFocus maxLength={100} onSubmitEditing={submit} returnKeyType="done" error={!!error} testID="org-name" />
          <HelperText type="error" visible={!!error}>{error}</HelperText>
          <View style={styles.swatches}>
            {ORG_COLORS.map(c => (
              <Pressable key={c} onPress={() => setColor(c)} accessibilityLabel={`Color ${c}`} testID={`org-color-${c}`} style={[styles.swatch, {backgroundColor: c, borderColor: color === c ? theme.colors.onSurface : 'transparent'}]}>
                {color === c && <MaterialDesignIcons name="check" size={18} color="#FFFFFF" />}
              </Pressable>
            ))}
          </View>
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onDismiss} disabled={busy}>Cancel</Button>
          <Button onPress={submit} loading={busy} disabled={busy} testID="org-save">Save</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

/**
 * Pick a folder or category (or none). `onCreate` lets the user add a new one without leaving the screen.
 * A dangling `value` (the folder was deleted) simply shows nothing selected.
 */
export function OrgPickerDialog({visible, title, noneLabel, items, value, onDismiss, onPick, onCreate}: {visible: boolean; title: string; noneLabel: string; items: OrgItem[]; value: string | null; onDismiss: () => void; onPick: (id: string | null) => void; onCreate: (name: string, color: string) => Promise<string>}) {
  const theme = useTheme();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Portal>
        <Dialog visible={visible && !creating} onDismiss={onDismiss} style={{maxHeight: '80%'}}>
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.ScrollArea style={{paddingHorizontal: 0}}>
            <ScrollView>
              <List.Item title={noneLabel} testID="org-pick-none" left={p => <List.Icon {...p} icon="cancel" />} right={p => (value === null || !items.some(i => i.id === value) ? <List.Icon {...p} icon="check" color={theme.colors.primary} /> : null)}
                onPress={() => { onPick(null); onDismiss(); }} />
              {items.map(i => (
                <List.Item key={i.id} title={i.name} testID={`org-pick-${i.name}`} left={p => <List.Icon {...p} icon="circle" color={orgColor(i.color)} />}
                  right={p => (value === i.id ? <List.Icon {...p} icon="check" color={theme.colors.primary} /> : null)} onPress={() => { onPick(i.id); onDismiss(); }} />
              ))}
              <List.Item title="Create new…" testID="org-pick-new" left={p => <List.Icon {...p} icon="plus" />} onPress={() => setCreating(true)} />
            </ScrollView>
          </Dialog.ScrollArea>
          <Dialog.Actions><Button onPress={onDismiss}>Close</Button></Dialog.Actions>
        </Dialog>
      </Portal>
      <OrgFormDialog
        visible={visible && creating}
        title="New"
        onDismiss={() => setCreating(false)}
        onSubmit={async (name, color) => {
          const id = await onCreate(name, color);
          onPick(id);
          setCreating(false);
          onDismiss();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  swatches: {flexDirection: 'row', flexWrap: 'wrap'},
  swatch: {width: 36, height: 36, borderRadius: 18, margin: 5, borderWidth: 2, alignItems: 'center', justifyContent: 'center'},
});
