import {create} from 'zustand';
import {authService, type AuthUser} from '../services/auth/authService';

type AuthState = {
  user: AuthUser | null;
  displayName: string;
  initializing: boolean;
  start: () => () => void;
  setDisplayName: (name: string) => void;
};

export const useAuthStore = create<AuthState>(set => ({
  user: null,
  displayName: '',
  initializing: true,
  // Subscribes to Firebase auth state (the session itself is persisted natively by the SDK).
  start: () =>
    authService.onAuthChanged(user =>
      set({user, displayName: user?.displayName ?? '', initializing: false}),
    ),
  setDisplayName: displayName => set({displayName}),
}));
