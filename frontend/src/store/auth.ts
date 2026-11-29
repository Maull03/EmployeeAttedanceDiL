import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';

const KEY_AUTH_TOKEN = 'auth_token';
const KEY_AUTH_USERNAME = 'auth_username';

interface AuthState {
  token: string | null;
  username: string | null;

  /** Simpan token dan username ke state dan SecureStore. */
  setToken: (token: string, username: string) => Promise<void>;

  /** Hapus token dan username dari state dan SecureStore. */
  clearToken: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  username: null,

  setToken: async (token: string, username: string) => {
    await Promise.all([
      SecureStore.setItemAsync(KEY_AUTH_TOKEN, token),
      SecureStore.setItemAsync(KEY_AUTH_USERNAME, username),
    ]);
    set({ token, username });
  },

  clearToken: async () => {
    await Promise.all([
      SecureStore.deleteItemAsync(KEY_AUTH_TOKEN),
      SecureStore.deleteItemAsync(KEY_AUTH_USERNAME),
    ]);
    set({ token: null, username: null });
  },
}));
