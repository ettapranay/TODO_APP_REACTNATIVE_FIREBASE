import AsyncStorage from '@react-native-async-storage/async-storage';
import {categoriesRepository, checklistsRepository, foldersRepository, notesRepository, tasksRepository} from '../../repositories';
import {dataVersion} from '../../repositories/dataVersion';
import type {Category, Folder} from '../../models/organization';
import {buildDocs, pushRecent, type SearchDoc} from '../../utils/search';

// ---------------------------------------------------------------------------------------------------------------------------
// Search corpus. Everything searchable is read from the local SQLite copy (free, offline, uncapped) and searched in memory.
// The corpus is reused until something changed locally or by sync (dataVersion), it is older than TTL_MS, or a refresh is forced.
// ---------------------------------------------------------------------------------------------------------------------------
export const PER_TYPE_CAP = Number.MAX_SAFE_INTEGER;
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

export const searchService = {
  async loadCorpus(force = false): Promise<Corpus> {
    const fresh = cache && !force && cache.version === dataVersion.value && Date.now() - cache.loadedAt < TTL_MS;
    if (fresh) return cache!;
    if (inflight) return inflight;
    const version = dataVersion.value;
    inflight = (async () => {
      // Local database: the whole account is searchable, with no cap and no Firestore reads.
      const [notes, tasks, lists, folders, categories] = await Promise.all([
        notesRepository.listEverything(),
        tasksRepository.listEverything(),
        checklistsRepository.listEverything(),
        foldersRepository.listEverything(),
        categoriesRepository.listEverything(),
      ]);
      const corpus: Corpus = {
        docs: buildDocs(notes, tasks, lists, folders),
        folders,
        categories,
        truncated: false,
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
