import React, {memo, useMemo} from 'react';
import {StyleSheet, View} from 'react-native';
import {Card, Chip, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import type {Note} from '../models/note';
import {useIsPending} from '../store/syncStore';
import {noteBackground} from '../theme/noteColors';
import {snippet} from '../utils/richText';

const fmt = (d: Date) => d.toLocaleDateString(undefined, {day: 'numeric', month: 'short'});

type Props = {note: Note; onPress: (n: Note) => void; onLongPress?: (n: Note) => void; trashed?: boolean; grid?: boolean};

export const NoteCard = memo(function NoteCard({note, onPress, onLongPress, trashed, grid}: Props) {
  const theme = useTheme();
  const pending = useIsPending('note', note.id);
  const bg = noteBackground(note.color, theme.dark, theme.colors.surfaceVariant);
  const body = useMemo(() => snippet(note.content, note.contentFormat), [note.content, note.contentFormat]);
  return (
    <Card mode="contained" style={[styles.card, grid && styles.gridCard, {backgroundColor: bg}]} onPress={() => onPress(note)} onLongPress={() => onLongPress?.(note)} testID={`note-${note.id}`}>
      <Card.Content>
        <View style={styles.titleRow}>
          <Text variant="titleMedium" numberOfLines={1} style={styles.title}>
            {note.title || 'Untitled'}
          </Text>
          {pending && <MaterialDesignIcons name="cloud-upload-outline" size={16} color={theme.colors.onSurfaceVariant} style={{marginRight: 6}} testID={`pending-${note.id}`} />}
          {note.isPinned && <MaterialDesignIcons name="pin" size={18} color={theme.colors.primary} />}
        </View>
        {!!body && (
          <Text variant="bodyMedium" numberOfLines={3} style={{color: theme.colors.onSurfaceVariant, marginTop: 4}}>
            {body}
          </Text>
        )}
        <View style={styles.footer}>
          <Text variant="labelSmall" style={{color: theme.colors.onSurfaceVariant}}>
            {trashed && note.deletedAt ? `Deleted ${fmt(note.deletedAt)}` : fmt(note.updatedAt)}
          </Text>
          {note.tags.slice(0, 3).map(t => (
            <Chip key={t} compact style={styles.chip} textStyle={styles.chipText}>
              {t}
            </Chip>
          ))}
        </View>
      </Card.Content>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {marginHorizontal: 16, marginBottom: 10, borderRadius: 16},
  gridCard: {flex: 1, marginHorizontal: 0, marginBottom: 0}, // spacing comes from the row (gap), so every card in a row is equally wide
  titleRow: {flexDirection: 'row', alignItems: 'center'},
  title: {flex: 1},
  footer: {flexDirection: 'row', alignItems: 'center', marginTop: 8, flexWrap: 'wrap'},
  chip: {marginLeft: 6, height: 24},
  chipText: {fontSize: 11, marginVertical: 0},
});
