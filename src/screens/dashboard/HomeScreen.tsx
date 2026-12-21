import React, {useCallback, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, useWindowDimensions, View} from 'react-native';
import {chunk, homeTileColumns} from '../../utils/layout';
import {Appbar, Card, FAB, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {NoteCard} from '../../components/NoteCard';
import {useOnRemoteChange} from '../../hooks/useOnRemoteChange';
import {SyncIndicator} from '../../components/SyncStatusDialog';
import {useAuthStore} from '../../store/authStore';
import {useNotesStore} from '../../store/notesStore';

type Props = NativeStackScreenProps<MainStackParamList, 'Home'>;

// Interim dashboard (notes + checklists). Tasks, folders, search arrive with M7-M9.
export function HomeScreen({navigation}: Props) {
  const theme = useTheme();
  const {width} = useWindowDimensions();
  const name = useAuthStore(s => s.displayName);
  const {pinned, items, loaded, refresh} = useNotesStore();
  useFocusEffect(useCallback(() => void refresh(), [refresh]));
  useOnRemoteChange(() => void refresh());
  const recent = [...pinned, ...items].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, 5);
  const count = pinned.length + items.length;
  const [fabOpen, setFabOpen] = useState(false);

  const Tile = ({icon, title, subtitle, bg, fg, onPress, id}: {icon: string; title: string; subtitle?: string; bg: string; fg: string; onPress: () => void; id: string}) => (
    <Card mode="contained" style={[styles.tile, {backgroundColor: bg}]} onPress={onPress} testID={id}>
      <Card.Content style={styles.tileContent}>
        <MaterialDesignIcons name={icon as never} size={28} color={fg} />
        <Text variant="titleMedium" style={{color: fg, marginTop: 8}}>{title}</Text>
        <Text variant="bodySmall" style={{color: fg}}>{subtitle ?? ' '}</Text>
      </Card.Content>
    </Card>
  );

  const c = theme.colors;
  const tiles = [
    {id: 'tile-notes', icon: 'note-text-outline', title: 'All notes', subtitle: loaded ? `${count}${items.length >= 30 ? '+' : ''} notes` : undefined, bg: c.primaryContainer, fg: c.onPrimaryContainer, onPress: () => navigation.navigate('Notes')},
    {id: 'tile-checklists', icon: 'checkbox-multiple-marked-outline', title: 'Checklists', bg: c.secondaryContainer, fg: c.onSecondaryContainer, onPress: () => navigation.navigate('Checklists')},
    {id: 'tile-tasks', icon: 'check-circle-outline', title: 'Tasks', bg: c.tertiaryContainer, fg: c.onTertiaryContainer, onPress: () => navigation.navigate('Tasks')},
    {id: 'tile-calendar', icon: 'calendar-month-outline', title: 'Calendar', bg: c.tertiaryContainer, fg: c.onTertiaryContainer, onPress: () => navigation.navigate('Calendar')},
    {id: 'tile-habits', icon: 'calendar-check-outline', title: 'Habits', bg: c.tertiaryContainer, fg: c.onTertiaryContainer, onPress: () => navigation.navigate('Habits')},
    {id: 'tile-goals', icon: 'target', title: 'Goals', bg: c.tertiaryContainer, fg: c.onTertiaryContainer, onPress: () => navigation.navigate('Goals')},
    {id: 'tile-projects', icon: 'view-column-outline', title: 'Projects', bg: c.tertiaryContainer, fg: c.onTertiaryContainer, onPress: () => navigation.navigate('Projects')},
    {id: 'tile-today', icon: 'calendar-today', title: 'Today', bg: c.surfaceVariant, fg: c.onSurfaceVariant, onPress: () => navigation.navigate('Tasks', {view: 'today'})},
    {id: 'tile-overdue', icon: 'alert-circle-outline', title: 'Overdue', bg: c.surfaceVariant, fg: c.onSurfaceVariant, onPress: () => navigation.navigate('Tasks', {view: 'overdue'})},
    {id: 'tile-folders', icon: 'folder-outline', title: 'Folders', bg: c.secondaryContainer, fg: c.onSecondaryContainer, onPress: () => navigation.navigate('Organize', {tab: 'folders'})},
    {id: 'tile-categories', icon: 'shape-outline', title: 'Categories', bg: c.secondaryContainer, fg: c.onSecondaryContainer, onPress: () => navigation.navigate('Organize', {tab: 'categories'})},
    {id: 'tile-archive', icon: 'archive-outline', title: 'Archive', bg: c.surfaceVariant, fg: c.onSurfaceVariant, onPress: () => navigation.navigate('Notes', {view: 'archive'})},
    {id: 'tile-trash', icon: 'delete-outline', title: 'Trash', bg: c.surfaceVariant, fg: c.onSurfaceVariant, onPress: () => navigation.navigate('Trash')},
  ];

  return (
    <View style={{flex: 1, backgroundColor: theme.colors.background}}>
      <Appbar.Header>
        <Appbar.Content title="Notes & Tasks" />
        <SyncIndicator />
        <Appbar.Action icon="account-circle-outline" onPress={() => navigation.navigate('Profile')} testID="open-profile" accessibilityLabel="Profile and settings" />
      </Appbar.Header>
      <ScrollView contentContainerStyle={{paddingBottom: 96}}>
        <Text variant="headlineSmall" style={styles.welcome} testID="welcome">
          Welcome{name ? `, ${name}` : ''}
        </Text>
        <Pressable onPress={() => navigation.navigate('Search')} style={[styles.search, {backgroundColor: theme.colors.surfaceVariant}]} testID="open-search" accessibilityLabel="Search">
          <MaterialDesignIcons name="magnify" size={24} color={theme.colors.onSurfaceVariant} />
          <Text style={{marginLeft: 12, color: theme.colors.onSurfaceVariant}}>Search notes, tasks, checklists</Text>
        </Pressable>
        {chunk(tiles, homeTileColumns(width)).map((row, i) => (
          <View key={i} style={styles.tiles}>
            {row.map(t => (
              <Tile key={t.id} {...t} />
            ))}
            {Array.from({length: homeTileColumns(width) - row.length}).map((_, k) => (
              <View key={`pad${k}`} style={styles.tile} />
            ))}
          </View>
        ))}
        {pinned.length > 0 && <Text variant="labelLarge" style={[styles.section, {color: theme.colors.primary}]}>Pinned</Text>}
        {pinned.slice(0, 3).map(n => (
          <NoteCard key={n.id} note={n} onPress={x => navigation.navigate('NoteEditor', {noteId: x.id})} />
        ))}
        <Text variant="labelLarge" style={[styles.section, {color: theme.colors.primary}]}>Recent</Text>
        {loaded && recent.length === 0 && (
          <Text style={{marginHorizontal: 20, color: theme.colors.onSurfaceVariant}}>Nothing here yet. Tap + to create your first note.</Text>
        )}
        {recent.map(n => (
          <NoteCard key={n.id} note={n} onPress={x => navigation.navigate('NoteEditor', {noteId: x.id})} />
        ))}
      </ScrollView>
      <FAB.Group
        open={fabOpen}
        visible
        icon={fabOpen ? 'close' : 'plus'}
        onStateChange={({open}) => setFabOpen(open)}
        testID="fab-group"
        fabStyle={undefined}
        actions={[
          {icon: 'note-plus-outline', label: 'Note', onPress: () => navigation.navigate('NoteEditor'), testID: 'fab-new-note'},
          {icon: 'check-circle-outline', label: 'Task', onPress: () => navigation.navigate('TaskEditor'), testID: 'fab-new-task'},
          {icon: 'checkbox-multiple-marked-outline', label: 'Checklist', onPress: () => navigation.navigate('ChecklistEditor'), testID: 'fab-new-checklist'},
          {icon: 'calendar-check-outline', label: 'Habit', onPress: () => navigation.navigate('HabitEditor'), testID: 'fab-new-habit'},
          {icon: 'target', label: 'Goal', onPress: () => navigation.navigate('GoalEditor'), testID: 'fab-new-goal'},
          {icon: 'calendar-plus', label: 'Event', onPress: () => navigation.navigate('EventEditor'), testID: 'fab-new-event'},
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  welcome: {marginHorizontal: 20, marginTop: 8, marginBottom: 12},
  search: {flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 14, paddingHorizontal: 16, height: 48, borderRadius: 24},
  tiles: {flexDirection: 'row', paddingHorizontal: 16, marginBottom: 10, gap: 10},
  tile: {flex: 1, borderRadius: 20},
  tileContent: {paddingVertical: 8},
  section: {marginHorizontal: 20, marginTop: 16, marginBottom: 8},
  fab: {position: 'absolute', right: 16, bottom: 24},
});
