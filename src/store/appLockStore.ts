import {create} from 'zustand';

/** In-memory only (never persisted): the app always starts locked on a cold start when app-lock is enabled. */
type AppLockState = {
  locked: boolean;
  setLocked: (locked: boolean) => void;
};

export const useAppLockStore = create<AppLockState>(set => ({
  locked: true,
  setLocked: locked => set({locked}),
}));
