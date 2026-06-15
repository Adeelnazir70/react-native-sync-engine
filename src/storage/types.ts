/**
 * Minimal async key/value storage contract. Implement this to persist the
 * local database wherever you like. `MemoryStorage` (default) and an
 * AsyncStorage adapter are provided.
 */
export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
