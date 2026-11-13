import {create} from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'light' | 'dark' | 'system';

type SettingsState = {
  hydrated: boolean;
  themeMode: ThemeMode;
  onboardingSeen: boolean;
  hydrate: () => Promise<void>;
  setThemeMode: (m: ThemeMode) => void;
  setOnboardingSeen: () => void;
};

const KEY = 'settings.v1';

const persist = (s: Pick<SettingsState, 'themeMode' | 'onboardingSeen'>) =>
  AsyncStorage.setItem(KEY, JSON.stringify({themeMode: s.themeMode, onboardingSeen: s.onboardingSeen})).catch(() => {});

export const useSettingsStore = create<SettingsState>((set, get) => ({
  hydrated: false,
  themeMode: 'system',
  onboardingSeen: false,
  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) {
        const v = JSON.parse(raw);
        set({themeMode: v.themeMode ?? 'system', onboardingSeen: !!v.onboardingSeen});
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
}));
