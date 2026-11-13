import React, {useCallback} from 'react';
import {ScrollView, StyleSheet, View} from 'react-native';
import {Appbar, Card, FAB, Text, useTheme} from 'react-native-paper';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {NoteCard} from '../../components/NoteCard';
import {useAuthStore} from '../../store/authStore';
import {useNotesStore} from '../../store/notesStore';

type Props = NativeStackScreenProps<MainStackParamList, 'Home'>;

// Interim dashboard (notes only). Tasks, folders, search, archive and trash tiles arrive with M6-M9.
export function HomeScreen({navigation}: Props) {
  const theme = useTheme();
  const name = useAuthStore(s => s.displayName);
  const {pinned, items, loaded, refresh} = useNotesStore();
  useFocusEffect(useCallback(() => void refresh(), [refresh]));
  const recent = [...pinned, ...items].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, 5);

  return (
    <View style={{flex: 1, backgroundColor: theme.colors.background}}>
      <Appbar.Header>
        <Appbar.Content title="Notes & Tasks" />
        <Appbar.Action icon="account-circle-outline" onPress={() => navigation.navigate('Profile')} testID="open-profile" />
      </Appbar.Header>
      <ScrollView contentContainerStyle={{paddingBottom: 96}}>
        <Text variant="headlineSmall" style={styles.welcome} testID="welcome">
          Welcome{name ? `, ${name}` : ''}
        </Text>
        <View style={styles.tiles}>
          <Card mode="contained" style={[styles.tile, {backgroundColor: theme.colors.primaryContainer}]} onPress={() => navigation.navigate('Notes')} testID="tile-notes">
            <Card.Content style={styles.tileContent}>
              <MaterialDesignIcons name="note-text-outline" size={28} color={theme.colors.onPrimaryContainer} />
              <Text variant="titleMedium" style={{color: theme.colors.onPrimaryContainer, marginTop: 8}}>All notes</Text>
              <Text variant="bodySmall" style={{color: theme.colors.onPrimaryContainer}}>{loaded ? `${pinned.length + items.length}${items.length >= 30 ? '+' : ''} notes` : ' '}</Text>
            </Card.Content>
          </Card>
          <Card mode="contained" style={[styles.tile, styles.tileGap, {backgroundColor: theme.colors.secondaryContainer}]} onPress={() => navigation.navigate('Notes', {view: 'archive'})} testID="tile-archive">
            <Card.Content style={styles.tileContent}>
              <MaterialDesignIcons name="archive-outline" size={28} color={theme.colors.onSecondaryContainer} />
              <Text variant="titleMedium" style={{color: theme.colors.onSecondaryContainer, marginTop: 8}}>Archive</Text>
            </Card.Content>
          </Card>
          <Card mode="contained" style={[styles.tile, styles.tileGap, {backgroundColor: theme.colors.surfaceVariant}]} onPress={() => navigation.navigate('Notes', {view: 'trash'})} testID="tile-trash">
            <Card.Content style={styles.tileContent}>
              <MaterialDesignIcons name="delete-outline" size={28} color={theme.colors.onSurfaceVariant} />
              <Text variant="titleMedium" style={{color: theme.colors.onSurfaceVariant, marginTop: 8}}>Trash</Text>
            </Card.Content>
          </Card>
        </View>
        {pinned.length > 0 && (
          <Text variant="labelLarge" style={[styles.section, {color: theme.colors.primary}]}>Pinned</Text>
        )}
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
      <FAB icon="plus" label="Note" style={styles.fab} onPress={() => navigation.navigate('NoteEditor')} testID="fab-new-note" />
    </View>
  );
}

const styles = StyleSheet.create({
  welcome: {marginHorizontal: 20, marginTop: 8, marginBottom: 12},
  tiles: {flexDirection: 'row', paddingHorizontal: 16, marginBottom: 8},
  tile: {flex: 1, borderRadius: 20},
  tileGap: {marginLeft: 10},
  tileContent: {paddingVertical: 8},
  section: {marginHorizontal: 20, marginTop: 16, marginBottom: 8},
  fab: {position: 'absolute', right: 16, bottom: 24},
});
