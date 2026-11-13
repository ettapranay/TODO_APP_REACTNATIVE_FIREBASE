import {create} from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {SortField} from '../models/common';

export type ThemeMode = 'light' | 'dark' | 'system';

type SettingsState = {
  hydrated: boolean;
  themeMode: ThemeMode;
  onboardingSeen: boolean;
  defaultNoteColor: string;
  defaultSort: SortField;
  moveCompletedChecklistItems: boolean; // default for NEW checklists: completed items sink to the bottom
  hydrate: () => Promise<void>;
  setThemeMode: (m: ThemeMode) => void;
  setOnboardingSeen: () => void;
  setDefaultNoteColor: (c: string) => void;
  setDefaultSort: (s: SortField) => void;
  setMoveCompletedChecklistItems: (v: boolean) => void;
};

const KEY = 'settings.v1';

const persist = (s: Pick<SettingsState, 'themeMode' | 'onboardingSeen' | 'defaultNoteColor' | 'defaultSort' | 'moveCompletedChecklistItems'>) =>
  AsyncStorage.setItem(
    KEY,
    JSON.stringify({
      themeMode: s.themeMode,
      onboardingSeen: s.onboardingSeen,
      defaultNoteColor: s.defaultNoteColor,
      defaultSort: s.defaultSort,
      moveCompletedChecklistItems: s.moveCompletedChecklistItems,
    }),
  ).catch(() => {});

export const useSettingsStore = create<SettingsState>((set, get) => ({
  hydrated: false,
  themeMode: 'system',
  onboardingSeen: false,
  defaultNoteColor: 'default',
  defaultSort: 'updatedAt',
  moveCompletedChecklistItems: false,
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
          moveCompletedChecklistItems: !!v.moveCompletedChecklistItems,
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
}));
