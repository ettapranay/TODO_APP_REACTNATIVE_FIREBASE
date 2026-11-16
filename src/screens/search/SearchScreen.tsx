import React, {useCallback, useMemo, useState} from 'react';
import {ActivityIndicator, FlatList, Keyboard, Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {Appbar, Button, Card, Chip, Menu, Searchbar, Text, useTheme} from 'react-native-paper';
import {FilterChip} from '../../components/FilterChip';
import {MaterialDesignIcons} from '@react-native-vector-icons/material-design-icons';
import {useFocusEffect} from '@react-navigation/native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {MainStackParamList} from '../../navigation/types';
import {recentSearches, searchService, type Corpus} from '../../services/search/searchService';
import {friendlyError} from '../../utils/firebaseErrors';
import {search, suggest, tagCounts, type SearchFilters, type SearchHit, type SearchKind} from '../../utils/search';

type Props = NativeStackScreenProps<MainStackParamList, 'Search'>;
type KindFilter = 'all' | SearchKind;
const KINDS: {key: KindFilter; label: string}[] = [
  {key: 'all', label: 'All'},
  {key: 'note', label: 'Notes'},
  {key: 'task', label: 'Tasks'},
  {key: 'checklist', label: 'Checklists'},
];
const ICON: Record<SearchKind, string> = {note: 'note-text-outline', task: 'check-circle-outline', checklist: 'checkbox-multiple-marked-outline'};

export function SearchScreen({navigation, route}: Props) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');
  const [archived, setArchived] = useState(false);
  const [folderId, setFolderId] = useState<string | null | undefined>(route.params?.folderId); // undefined = any, null = no folder
  const [tag, setTag] = useState<string | undefined>();
  const [folderMenu, setFolderMenu] = useState(false);
  const [corpus, setCorpus] = useState<Corpus | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [recent, setRecent] = useState<string[]>([]);

  const load = useCallback(async (force = false) => {
    setLoading(true);
    setError('');
    try {
      setCorpus(await searchService.loadCorpus(force));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
      recentSearches.get().then(setRecent);
    }, [load]),
  );

  const filters: SearchFilters = useMemo(
    () => ({kinds: kind === 'all' ? undefined : [kind], includeArchived: archived, folderId, tag}),
    [kind, archived, folderId, tag],
  );
  const hasQuery = query.trim().length > 0;
  const hits = useMemo(() => (corpus && hasQuery ? search(corpus.docs, query, filters) : []), [corpus, query, filters, hasQuery]);
  const suggestions = useMemo(() => (corpus && hasQuery ? suggest(corpus.docs, query, recent, 6) : []), [corpus, query, recent, hasQuery]);
  const tags = useMemo(() => (corpus ? tagCounts(corpus.docs).slice(0, 10) : []), [corpus]);
  const folderName = folderId === undefined ? 'Any folder' : folderId === null ? 'No folder' : corpus?.folders.find(f => f.id === folderId)?.name ?? 'Folder';

  const commit = (q: string) => {
    if (q.trim()) recentSearches.add(q).then(setRecent);
  };
  const open = (h: SearchHit) => {
    commit(query);
    Keyboard.dismiss();
    if (h.doc.kind === 'note') navigation.navigate('NoteEditor', {noteId: h.doc.id});
    else if (h.doc.kind === 'task') navigation.navigate('TaskDetail', {taskId: h.doc.id});
    else navigation.navigate('ChecklistEditor', {checklistId: h.doc.id});
  };
  const applySuggestion = (s: string) => {
    const words = query.trimEnd().split(/\s+/);
    const isRecent = recent.includes(s);
    setQuery(isRecent ? s : [...words.slice(0, -1), s].join(' ') + ' ');
  };

  let body: React.ReactNode;
  if (loading && !corpus) {
    body = <ActivityIndicator style={styles.center} />;
  } else if (error && !corpus) {
    body = (
      <View style={styles.center}>
        <MaterialDesignIcons name="alert-circle-outline" size={48} color={theme.colors.error} />
        <Text style={styles.msg}>{error}</Text>
        <Button mode="contained" onPress={() => load(true)}>Retry</Button>
      </View>
    );
  } else if (!hasQuery) {
    body = (
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingBottom: 48}}>
        {recent.length > 0 ? (
          <View>
            <View style={styles.recentHeader}>
              <Text variant="labelLarge" style={{color: theme.colors.primary}}>Recent searches</Text>
              <Button compact onPress={() => recentSearches.clear().then(() => setRecent([]))} testID="clear-history">Clear history</Button>
            </View>
            {recent.map(r => (
              <Pressable key={r} onPress={() => setQuery(r)} style={styles.recentRow} testID={`recent-${r}`}>
                <MaterialDesignIcons name="history" size={22} color={theme.colors.onSurfaceVariant} />
                <Text style={{marginLeft: 16, flex: 1}}>{r}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={styles.center}>
            <MaterialDesignIcons name="magnify" size={64} color={theme.colors.outline} />
            <Text variant="titleMedium" style={styles.msg}>Search everything</Text>
            <Text style={{color: theme.colors.onSurfaceVariant, textAlign: 'center'}}>Notes, tasks, checklist items, tags and folder names.</Text>
          </View>
        )}
        {tags.length > 0 && (
          <View style={{marginTop: 12}}>
            <Text variant="labelLarge" style={[styles.pad, {color: theme.colors.primary}]}>Tags</Text>
            <View style={styles.tagRow}>
              {tags.map(t => (
                <Chip key={t.tag} compact style={styles.tagChip} onPress={() => setQuery(t.tag)} testID={`tag-${t.tag}`}>{t.tag} · {t.count}</Chip>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    );
  } else if (hits.length === 0) {
    body = (
      <View style={styles.center}>
        <MaterialDesignIcons name="text-search-variant" size={64} color={theme.colors.outline} />
        <Text variant="titleMedium" style={styles.msg} testID="no-results">No results for "{query.trim()}"</Text>
        <Text style={{color: theme.colors.onSurfaceVariant, textAlign: 'center'}}>
          Try fewer or different words{archived ? '' : ', or include archived notes'}{folderId !== undefined ? ', or search in any folder' : ''}.
        </Text>
      </View>
    );
  } else {
    body = (
      <FlatList
        data={hits}
        keyboardShouldPersistTaps="handled"
        keyExtractor={h => `${h.doc.kind}-${h.doc.id}`}
        contentContainerStyle={{paddingBottom: 48, paddingTop: 4}}
        ListHeaderComponent={
          <Text variant="labelMedium" style={[styles.pad, {color: theme.colors.onSurfaceVariant, marginBottom: 6}]} testID="result-count">
            {hits.length} result{hits.length === 1 ? '' : 's'}
          </Text>
        }
        ListFooterComponent={
          corpus?.truncated ? (
            <Text variant="labelSmall" style={[styles.pad, {color: theme.colors.onSurfaceVariant, marginTop: 8}]}>
              Only your most recent items are searched. Full search arrives with offline mode.
            </Text>
          ) : undefined
        }
        renderItem={({item: h}) => (
          <Card mode="contained" style={[styles.card, {backgroundColor: theme.colors.surfaceVariant}]} onPress={() => open(h)} testID={`hit-${h.doc.id}`}>
            <Card.Content style={styles.hitRow}>
              <MaterialDesignIcons name={ICON[h.doc.kind] as never} size={24} color={theme.colors.primary} />
              <View style={{flex: 1, marginLeft: 14}}>
                <Text variant="titleMedium" numberOfLines={1}>{h.doc.title || 'Untitled'}</Text>
                {!!h.snippet && <Text variant="bodyMedium" numberOfLines={2} style={{color: theme.colors.onSurfaceVariant}}>{h.snippet}</Text>}
                <Text variant="labelSmall" style={{color: theme.colors.onSurfaceVariant, marginTop: 4}}>
                  {[h.doc.kind, h.doc.folderName || null, h.doc.archived ? 'archived' : null, h.doc.completed ? 'completed' : null, `matched in ${h.matchedIn.join(', ')}`].filter(Boolean).join(' · ')}
                </Text>
              </View>
            </Card.Content>
          </Card>
        )}
      />
    );
  }

  return (
    <View style={[styles.flex, {backgroundColor: theme.colors.background}]}>
      <Appbar.Header>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Searchbar disableFullscreenUI
          autoFocus
          placeholder="Search notes, tasks, checklists"
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => commit(query)}
          returnKeyType="search"
          autoCapitalize="none"
          style={styles.bar}
          testID="search-input"
        />
      </Appbar.Header>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
          {KINDS.map(k => (
            <FilterChip key={k.key} selected={kind === k.key} onPress={() => setKind(k.key)} testID={`kind-${k.key}`}>{k.label}</FilterChip>
          ))}
          <FilterChip selected={archived} icon="archive-outline" onPress={() => setArchived(a => !a)} testID="filter-archived">Archived</FilterChip>
          <Menu
            visible={folderMenu}
            onDismiss={() => setFolderMenu(false)}
            anchor={<FilterChip selected={folderId !== undefined} icon="folder-outline" onPress={() => setFolderMenu(true)} onClose={folderId !== undefined ? () => setFolderId(undefined) : undefined} testID="filter-folder">{folderName}</FilterChip>}>
            <Menu.Item title="Any folder" leadingIcon={folderId === undefined ? 'check' : undefined} onPress={() => { setFolderId(undefined); setFolderMenu(false); }} testID="folder-any" />
            <Menu.Item title="No folder" leadingIcon={folderId === null ? 'check' : undefined} onPress={() => { setFolderId(null); setFolderMenu(false); }} testID="folder-none" />
            {corpus?.folders.map(f => (
              <Menu.Item key={f.id} title={f.name} leadingIcon={folderId === f.id ? 'check' : undefined} onPress={() => { setFolderId(f.id); setFolderMenu(false); }} testID={`folder-${f.name}`} />
            ))}
          </Menu>
          {tag && <FilterChip selected icon="tag-outline" onClose={() => setTag(undefined)} testID="filter-tag">{tag}</FilterChip>}
        </ScrollView>
        {hasQuery && suggestions.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
            {suggestions.map(s => (
              <Chip key={s} compact mode="outlined" icon="magnify" style={styles.chip} onPress={() => applySuggestion(s)} testID={`suggest-${s}`}>{s}</Chip>
            ))}
          </ScrollView>
        )}
      </View>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {alignItems: 'center', justifyContent: 'center', padding: 24, flexGrow: 1, marginTop: 40},
  msg: {marginVertical: 12, textAlign: 'center'},
  bar: {flex: 1, marginRight: 8, height: 44},
  chips: {paddingHorizontal: 12, paddingVertical: 6},
  chip: {marginRight: 8},
  pad: {marginHorizontal: 20},
  recentHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 20, paddingRight: 8},
  recentRow: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12},
  tagRow: {flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, marginTop: 6},
  tagChip: {marginRight: 8, marginBottom: 8},
  card: {marginHorizontal: 16, marginBottom: 8, borderRadius: 16},
  hitRow: {flexDirection: 'row', alignItems: 'flex-start'},
});
