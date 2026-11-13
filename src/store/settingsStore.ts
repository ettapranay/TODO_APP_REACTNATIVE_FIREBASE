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
  hydrate: () => Promise<void>;
  setThemeMode: (m: ThemeMode) => void;
  setOnboardingSeen: () => void;
  setDefaultNoteColor: (c: string) => void;
  setDefaultSort: (s: SortField) => void;
};

const KEY = 'settings.v1';

const persist = (s: Pick<SettingsState, 'themeMode' | 'onboardingSeen' | 'defaultNoteColor' | 'defaultSort'>) =>
  AsyncStorage.setItem(
    KEY,
    JSON.stringify({themeMode: s.themeMode, onboardingSeen: s.onboardingSeen, defaultNoteColor: s.defaultNoteColor, defaultSort: s.defaultSort}),
  ).catch(() => {});

export const useSettingsStore = create<SettingsState>((set, get) => ({
  hydrated: false,
  themeMode: 'system',
  onboardingSeen: false,
  defaultNoteColor: 'default',
  defaultSort: 'updatedAt',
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
}));
