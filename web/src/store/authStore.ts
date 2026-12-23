import { create } from 'zustand';

const TOKEN_KEY = 'admin_jwt_session';
const USER_KEY = 'admin_username_session';

function safeSessionGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSessionSet(key: string, value: string | null): void {
  try {
    if (value === null) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, value);
    }
  } catch {
    /* ignore storage errors */
  }
}

interface AuthState {
  token: string | null;
  username: string | null;
  setSession: (token: string, username: string) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: safeSessionGet(TOKEN_KEY),
  username: safeSessionGet(USER_KEY),
  setSession: (token, username) => {
    safeSessionSet(TOKEN_KEY, token);
    safeSessionSet(USER_KEY, username);
    set({ token, username });
  },
  clearSession: () => {
    safeSessionSet(TOKEN_KEY, null);
    safeSessionSet(USER_KEY, null);
    set({ token: null, username: null });
  },
}));
