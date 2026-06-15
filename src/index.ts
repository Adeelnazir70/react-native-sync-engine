/**
 * react-native-offline-sync
 * Offline-first, local-first sync engine with conflict-free (CRDT) merge.
 * The client is free; pair it with a hosted SyncTransport for cross-device sync.
 */

// Store
export { SyncStore } from './core/SyncStore';
export type { SyncStoreOptions } from './core/SyncStore';

// Network
export { NetworkController } from './core/network';

// Storage
export { MemoryStorage } from './storage/memory';
export type { StorageAdapter } from './storage/types';
// Note: AsyncStorageAdapter is exported from 'react-native-offline-sync/async-storage'
// so apps that don't use it never bundle AsyncStorage.

// Transport
export { InMemorySyncServer } from './transport/InMemorySyncServer';
export { HttpSyncTransport } from './transport/HttpSyncTransport';
export type { HttpSyncTransportOptions } from './transport/HttpSyncTransport';
export type { SyncTransport, PullResult } from './transport/types';

// React
export {
  SyncProvider,
  useSyncStore,
  useCollection,
  useDocument,
  useSyncStatus,
} from './react/hooks';
export type { SyncProviderProps } from './react/hooks';

// Core merge utilities (advanced / custom use)
export { mergeDocState, mergeField, materialize } from './core/lww';
export { HLC, compareTs } from './core/hlc';

// Types
export type {
  Doc,
  DocState,
  Change,
  TaggedValue,
  Timestamp,
  SyncStatus,
} from './types';
