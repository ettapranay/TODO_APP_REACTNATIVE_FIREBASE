import AsyncStorage from '@react-native-async-storage/async-storage';
import {categoriesRepository, checklistsRepository, foldersRepository, notesRepository, tasksRepository} from '../../repositories';
import {dataVersion} from '../../repositories/firestore/base';
import type {Category, Folder} from '../../models/organization';
import {buildDocs, pushRecent, type SearchDoc} from '../../utils/search';

// ---------------------------------------------------------------------------------------------------------------------------
// Search corpus. Firestore has no text search, so everything searchable is loaded once (capped) and searched in memory.
// Cost: up to PER_TYPE_CAP reads for each of notes / tasks / checklists per load (<= 900 reads). The corpus is reused until
//  - something was written through the repositories (dataVersion changed), or
//  - it is older than TTL_MS, or
//  - the caller forces a refresh (pull to refresh).
// Limitation (documented): only the PER_TYPE_CAP most recently updated items of each type are searchable. Milestone M10 replaces
// this with a full local SQLite copy and removes both the cap and the read cost.
// ---------------------------------------------------------------------------------------------------------------------------
export const PER_TYPE_CAP = 300;
const TTL_MS = 5 * 60_000;

export interface Corpus {
  docs: SearchDoc[];
  folders: Folder[];
  categories: Category[];
  truncated: boolean; // some type hit the cap
  loadedAt: number;
}

let cache: (Corpus & {version: number}) | null = null;
let inflight: Promise<Corpus> | null = null;

async function fetchAll<T>(fetch: (cursor?: unknown) => Promise<{items: T[]; cursor: unknown | null}>): Promise<{items: T[]; capped: boolean}> {
  const items: T[] = [];
  let cursor: unknown | null = null;
  do {
    const p: {items: T[]; cursor: unknown | null} = await fetch(cursor ?? undefined);
    items.push(...p.items);
    cursor = p.cursor;
  } while (cursor && items.length < PER_TYPE_CAP);
  return {items: items.slice(0, PER_TYPE_CAP), capped: !!cursor};
}

export const searchService = {
  async loadCorpus(force = false): Promise<Corpus> {
    const fresh = cache && !force && cache.version === dataVersion.value && Date.now() - cache.loadedAt < TTL_MS;
    if (fresh) return cache!;
    if (inflight) return inflight;
    const version = dataVersion.value;
    inflight = (async () => {
      const [notes, tasks, lists, folders, categories] = await Promise.all([
        fetchAll(c => notesRepository.listAllActive({pageSize: 100, cursor: c})),
        fetchAll(c => tasksRepository.listAllActive({pageSize: 100, cursor: c})),
        fetchAll(c => checklistsRepository.listActive({pageSize: 100, cursor: c})),
        foldersRepository.listAll(),
        categoriesRepository.listAll(),
      ]);
      const corpus: Corpus = {
        docs: buildDocs(notes.items, tasks.items, lists.items, folders.items),
        folders: folders.items,
        categories: categories.items,
        truncated: notes.capped || tasks.capped || lists.capped,
        loadedAt: Date.now(),
      };
      cache = {...corpus, version};
      return corpus;
    })().finally(() => {
      inflight = null;
    });
    return inflight;
  },
  invalidate() {
    cache = null;
  },
};

// ---- recent searches (device-local) ----
const RECENT_KEY = 'search.recent.v1';
export const recentSearches = {
  async get(): Promise<string[]> {
    try {
      const raw = await AsyncStorage.getItem(RECENT_KEY);
      const v = raw ? JSON.parse(raw) : [];
      return Array.isArray(v) ? v.filter((x: unknown): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  },
  async add(q: string): Promise<string[]> {
    const next = pushRecent(await recentSearches.get(), q);
    await AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {});
    return next;
  },
  async clear(): Promise<void> {
    await AsyncStorage.removeItem(RECENT_KEY).catch(() => {});
  },
};
