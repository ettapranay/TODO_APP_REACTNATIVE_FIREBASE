import {create} from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {SortField} from '../models/common';
import {clampRetention, DEFAULT_RETENTION_DAYS} from '../utils/trash';
import type {NotesLayout} from '../utils/layout';

export type ThemeMode = 'light' | 'dark' | 'system';

type SettingsState = {
  hydrated: boolean;
  themeMode: ThemeMode;
  onboardingSeen: boolean;
  defaultNoteColor: string;
  defaultSort: SortField;
  notesLayout: NotesLayout; // notes list as one column or as a grid
  moveCompletedChecklistItems: boolean; // default for NEW checklists: completed items sink to the bottom
  trashRetentionDays: number; // trashed items are deleted automatically after this many days
  appLockEnabled: boolean; // PIN lock on app background/cold start (see src/store/appLockStore.ts for the live locked/unlocked flag)
  hydrate: () => Promise<void>;
  setNotesLayout: (l: NotesLayout) => void;
  setThemeMode: (m: ThemeMode) => void;
  setOnboardingSeen: () => void;
  setDefaultNoteColor: (c: string) => void;
  setDefaultSort: (s: SortField) => void;
  setMoveCompletedChecklistItems: (v: boolean) => void;
  setTrashRetentionDays: (d: number) => void;
  setAppLockEnabled: (v: boolean) => void;
};

const KEY = 'settings.v1';

const persist = (s: Pick<SettingsState, 'themeMode' | 'onboardingSeen' | 'defaultNoteColor' | 'defaultSort' | 'notesLayout' | 'moveCompletedChecklistItems' | 'trashRetentionDays' | 'appLockEnabled'>) =>
  AsyncStorage.setItem(
    KEY,
    JSON.stringify({
      themeMode: s.themeMode,
      onboardingSeen: s.onboardingSeen,
      defaultNoteColor: s.defaultNoteColor,
      defaultSort: s.defaultSort,
      notesLayout: s.notesLayout,
      moveCompletedChecklistItems: s.moveCompletedChecklistItems,
      trashRetentionDays: s.trashRetentionDays,
      appLockEnabled: s.appLockEnabled,
    }),
  ).catch(() => {});

export const useSettingsStore = create<SettingsState>((set, get) => ({
  hydrated: false,
  themeMode: 'system',
  onboardingSeen: false,
  defaultNoteColor: 'default',
  defaultSort: 'updatedAt',
  notesLayout: 'list',
  moveCompletedChecklistItems: false,
  trashRetentionDays: DEFAULT_RETENTION_DAYS,
  appLockEnabled: false,
  setNotesLayout: notesLayout => {
    set({notesLayout});
    persist(get());
  },
  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) {
        const v = JSON.parse(raw);
        set({
          themeMode: v.themeMode ?? 'system',
          onboardingSeen: !!v.onboardingSeen,
          defaultNoteColor: v.defaultNoteColor ?? 'default',
          defaultSort: v.defaultSort ?? 'updatedAt',
          notesLayout: v.notesLayout === 'grid' ? 'grid' : 'list',
          moveCompletedChecklistItems: !!v.moveCompletedChecklistItems,
          trashRetentionDays: clampRetention(Number(v.trashRetentionDays ?? DEFAULT_RETENTION_DAYS)),
          appLockEnabled: !!v.appLockEnabled,
        });
      }
    } catch {
      // fall back to defaults
    }
    set({hydrated: true});
  },
  setThemeMode: themeMode => {
    set({themeMode});
    persist(get());
  },
  setOnboardingSeen: () => {
    set({onboardingSeen: true});
    persist(get());
  },
  setDefaultNoteColor: defaultNoteColor => {
    set({defaultNoteColor});
    persist(get());
  },
  setDefaultSort: defaultSort => {
    set({defaultSort});
    persist(get());
  },
  setMoveCompletedChecklistItems: moveCompletedChecklistItems => {
    set({moveCompletedChecklistItems});
    persist(get());
  },
  setTrashRetentionDays: d => {
    set({trashRetentionDays: clampRetention(d)});
    persist(get());
  },
  setAppLockEnabled: appLockEnabled => {
    set({appLockEnabled});
    persist(get());
  },
}));
