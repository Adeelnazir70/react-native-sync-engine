/**
 * Persistent storage backed by AsyncStorage. Import ONLY if you use it — it
 * pulls in `@react-native-async-storage/async-storage`, which you must install:
 *
 *     npx expo install @react-native-async-storage/async-storage
 *
 * Usage:
 *     import { AsyncStorageAdapter } from 'react-native-offline-sync/async-storage';
 *     const store = new SyncStore({ storage: new AsyncStorageAdapter() });
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StorageAdapter } from './types';

export class AsyncStorageAdapter implements StorageAdapter {
  constructor(private readonly prefix = 'rnos:') {}

  async getItem(key: string): Promise<string | null> {
    return AsyncStorage.getItem(this.prefix + key);
  }

  async setItem(key: string, value: string): Promise<void> {
    await AsyncStorage.setItem(this.prefix + key, value);
  }

  async removeItem(key: string): Promise<void> {
    await AsyncStorage.removeItem(this.prefix + key);
  }
}
