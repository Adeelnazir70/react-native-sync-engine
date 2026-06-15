import React, { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import { SyncStore } from '../core/SyncStore';
import { Doc, SyncStatus } from '../types';

const SyncContext = createContext<SyncStore | null>(null);

export interface SyncProviderProps {
  store: SyncStore;
  children: React.ReactNode;
}

/** Provides a SyncStore to the hooks below. */
export function SyncProvider({ store, children }: SyncProviderProps) {
  return <SyncContext.Provider value={store}>{children}</SyncContext.Provider>;
}

/** Get the store from context (throws if no provider). */
export function useSyncStore(): SyncStore {
  const store = useContext(SyncContext);
  if (!store) throw new Error('useSyncStore must be used within a <SyncProvider>');
  return store;
}

/**
 * Reactively read a whole collection. Re-renders whenever the data changes —
 * from local writes OR incoming sync. Optionally sort the results.
 */
export function useCollection<T extends Doc = Doc>(
  collection: string,
  options?: { store?: SyncStore; sort?: (a: T, b: T) => number }
): T[] {
  const ctx = useContext(SyncContext);
  const store = options?.store ?? ctx;
  if (!store) throw new Error('useCollection needs a <SyncProvider> or an explicit store');

  const revision = useSyncExternalStore(store.subscribe.bind(store), store.getRevision, store.getRevision);
  return useMemo(() => {
    const docs = store.getAll(collection) as T[];
    return options?.sort ? docs.slice().sort(options.sort) : docs;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, collection, revision]);
}

/** Reactively read a single document by id. */
export function useDocument<T extends Doc = Doc>(
  collection: string,
  id: string,
  options?: { store?: SyncStore }
): T | null {
  const ctx = useContext(SyncContext);
  const store = options?.store ?? ctx;
  if (!store) throw new Error('useDocument needs a <SyncProvider> or an explicit store');

  const revision = useSyncExternalStore(store.subscribe.bind(store), store.getRevision, store.getRevision);
  return useMemo(() => store.get(collection, id) as T | null, [store, collection, id, revision]);
}

/** Reactively read sync status (online, pending count, last sync, syncing). */
export function useSyncStatus(store?: SyncStore): SyncStatus {
  const ctx = useContext(SyncContext);
  const s = store ?? ctx;
  if (!s) throw new Error('useSyncStatus needs a <SyncProvider> or an explicit store');

  const revision = useSyncExternalStore(s.subscribe.bind(s), s.getRevision, s.getRevision);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => s.getStatus(), [s, revision]);
}
