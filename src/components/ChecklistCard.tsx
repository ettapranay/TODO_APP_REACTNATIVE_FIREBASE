import React, {memo, useMemo} from 'react';
import {StyleSheet, View} from 'react-native';
import {Card, ProgressBar, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import type {Checklist} from '../models/organization';
import {displayItems, progress} from '../utils/checklist';

type Props = {checklist: Checklist; onPress: (c: Checklist) => void; onLongPress?: (c: Checklist) => void};

export const ChecklistCard = memo(function ChecklistCard({checklist, onPress, onLongPress}: Props) {
  const theme = useTheme();
  const p = useMemo(() => progress(checklist.items), [checklist.items]);
  const preview = useMemo(() => displayItems(checklist.items, checklist.moveCompleted).slice(0, 3), [checklist.items, checklist.moveCompleted]);
  return (
    <Card mode="contained" style={[styles.card, {backgroundColor: theme.colors.surfaceVariant}]} onPress={() => onPress(checklist)} onLongPress={() => onLongPress?.(checklist)} testID={`checklist-${checklist.id}`}>
      <Card.Content>
        <Text variant="titleMedium" numberOfLines={1}>{checklist.title || 'Untitled checklist'}</Text>
        {preview.map(i => (
          <View key={i.id} style={styles.row}>
            <MaterialDesignIcons name={i.done ? 'checkbox-marked-outline' : 'checkbox-blank-outline'} size={18} color={theme.colors.onSurfaceVariant} />
            <Text variant="bodyMedium" numberOfLines={1} style={[styles.item, {color: theme.colors.onSurfaceVariant}, i.done && styles.done]}>
              {i.text}
            </Text>
          </View>
        ))}
        {p.total > preview.length && (
          <Text variant="labelSmall" style={{color: theme.colors.onSurfaceVariant, marginTop: 2}}>+{p.total - preview.length} more</Text>
        )}
        <View style={styles.footer}>
          <Text variant="labelMedium" testID="progress-text" style={{color: theme.colors.primary}}>
            {p.total === 0 ? 'No items' : `${p.done}/${p.total} completed · ${p.percent}%`}
          </Text>
        </View>
        {p.total > 0 && <ProgressBar progress={p.done / p.total} style={styles.bar} />}
      </Card.Content>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {marginHorizontal: 16, marginBottom: 10, borderRadius: 16},
  row: {flexDirection: 'row', alignItems: 'center', marginTop: 6},
  item: {marginLeft: 8, flex: 1},
  done: {textDecorationLine: 'line-through', opacity: 0.6},
  footer: {marginTop: 10},
  bar: {marginTop: 6, height: 6, borderRadius: 3},
});
