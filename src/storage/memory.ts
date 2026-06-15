import { StorageAdapter } from './types';

/**
 * In-memory storage — data lives only for the session. Useful for tests, demos,
 * and simulating multiple independent devices in one process.
 */
export class MemoryStorage implements StorageAdapter {
  private map = new Map<string, string>();

  async getItem(key: string): Promise<string | null> {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.map.delete(key);
  }
}
