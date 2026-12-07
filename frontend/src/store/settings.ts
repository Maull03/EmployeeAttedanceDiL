import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL, DEVICE_KEY } from '../lib/env';
import { apiClient } from '../api/client';

const KEY_BASE_URL = 'api_base_url';
const KEY_DEVICE_KEY = 'device_key';

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

interface SettingsState {
  baseUrl: string;
  deviceKey: string;

  /** Perbarui baseUrl di state, apiClient, dan SecureStore. */
  setBaseUrl: (url: string) => Promise<void>;

  /** Perbarui deviceKey di state, apiClient, dan SecureStore. */
  setDeviceKey: (key: string) => Promise<void>;

  /** Hapus override SecureStore agar kembali memakai nilai .env. */
  resetSettings: () => Promise<void>;

  /**
   * Inisialisasi settings dari SecureStore.
   * Panggil satu kali saat app pertama dimuat.
   */
  initSettings: () => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  baseUrl: API_BASE_URL,
  deviceKey: DEVICE_KEY,

  setBaseUrl: async (url: string) => {
    const clean = normalizeBaseUrl(url);
    await SecureStore.setItemAsync(KEY_BASE_URL, clean);
    apiClient.defaults.baseURL = clean;
    set({ baseUrl: clean });
  },

  setDeviceKey: async (key: string) => {
    const clean = key.trim();
    await SecureStore.setItemAsync(KEY_DEVICE_KEY, clean);
    apiClient.defaults.headers.common['X-Device-Key'] = clean;
    set({ deviceKey: clean });
  },

  resetSettings: async () => {
    await Promise.all([
      SecureStore.deleteItemAsync(KEY_BASE_URL),
      SecureStore.deleteItemAsync(KEY_DEVICE_KEY),
    ]);
    apiClient.defaults.baseURL = API_BASE_URL;
    apiClient.defaults.headers.common['X-Device-Key'] = DEVICE_KEY;
    set({ baseUrl: API_BASE_URL, deviceKey: DEVICE_KEY });
  },

  initSettings: async () => {
    const [storedBaseUrl, storedDeviceKey] = await Promise.all([
      SecureStore.getItemAsync(KEY_BASE_URL),
      SecureStore.getItemAsync(KEY_DEVICE_KEY),
    ]);

    set({
      baseUrl: storedBaseUrl ? normalizeBaseUrl(storedBaseUrl) : API_BASE_URL,
      deviceKey: storedDeviceKey ?? DEVICE_KEY,
    });
  },
}));
