import { Change, DocState, Doc, DELETED_FIELD, SyncStatus } from '../types';
import { HLC } from './hlc';
import { mergeDocState, materialize, maxTimestamp } from './lww';
import { NetworkController } from './network';
import { StorageAdapter } from '../storage/types';
import { MemoryStorage } from '../storage/memory';
import { SyncTransport } from '../transport/types';

export interface SyncStoreOptions {
  /** Stable id for this device/install. Generated if omitted. */
  nodeId?: string;
  /** Where to persist the local DB. Defaults to in-memory. */
  storage?: StorageAdapter;
  /** The backend transport. Omit for a purely-local store. */
  transport?: SyncTransport;
  /** Online/offline controller. A default (online) one is created if omitted. */
  network?: NetworkController;
  /** Auto-sync interval in ms while online. Set 0 to disable. Default 4000. */
  autoSyncIntervalMs?: number;
  /** Namespace for persistence keys (lets multiple stores share one storage). */
  namespace?: string;
}

interface PersistShape {
  collections: Record<string, Record<string, DocState>>;
  outbox: Change[];
  cursor: number;
  lastSyncedAt: number | null;
}

type Listener = () => void;

/**
 * The local-first database. Reads and writes happen instantly against an
 * in-memory copy (persisted in the background). Writes are also appended to an
 * outbox; when online, `sync()` pushes the outbox and pulls + merges remote
 * changes conflict-free. Subscribe for reactive UI; a revision counter makes it
 * trivial to use with React's useSyncExternalStore.
 */
export class SyncStore {
  readonly nodeId: string;
  private storage: StorageAdapter;
  private transport?: SyncTransport;
  private network: NetworkController;
  private hlc: HLC;
  private autoSyncIntervalMs: number;
  private ns: string;

  private collections = new Map<string, Map<string, DocState>>();
  private outbox: Change[] = [];
  private cursor = 0;
  private lastSyncedAt: number | null = null;
  private syncing = false;

  private revision = 0;
  private listeners = new Set<Listener>();
  private loaded = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private unsubscribeNetwork?: () => void;

  constructor(options: SyncStoreOptions = {}) {
    this.nodeId = options.nodeId ?? generateNodeId();
    this.storage = options.storage ?? new MemoryStorage();
    this.transport = options.transport;
    this.network = options.network ?? new NetworkController(true);
    this.autoSyncIntervalMs = options.autoSyncIntervalMs ?? 4000;
    this.ns = options.namespace ?? 'default';
    this.hlc = new HLC(this.nodeId);
  }

  // ── lifecycle ────────────────────────────────────────────────

  /** Load persisted data and start auto-sync. Call once at startup. */
  async init(): Promise<void> {
    if (this.loaded) return;
    await this.load();
    this.loaded = true;

    this.unsubscribeNetwork = this.network.subscribe((online) => {
      if (online) void this.sync();
      this.bump();
    });

    if (this.autoSyncIntervalMs > 0 && this.transport) {
      this.timer = setInterval(() => {
        if (this.network.isOnline()) void this.sync();
      }, this.autoSyncIntervalMs);
    }
    this.bump();
  }

  /** Stop timers and listeners. */
  dispose(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.unsubscribeNetwork?.();
    this.listeners.clear();
  }

  // ── reads ────────────────────────────────────────────────────

  /** All non-deleted documents in a collection. */
  getAll(collection: string): Doc[] {
    const docs = this.collections.get(collection);
    if (!docs) return [];
    const out: Doc[] = [];
    for (const [id, state] of docs) {
      const doc = materialize(id, state);
      if (doc) out.push(doc);
    }
    return out;
  }

  /** A single document, or null if missing/deleted. */
  get(collection: string, id: string): Doc | null {
    const state = this.collections.get(collection)?.get(id);
    return state ? materialize(id, state) : null;
  }

  // ── writes ───────────────────────────────────────────────────

  /** Create or update fields of a document. Returns the document id. */
  put(collection: string, id: string, fields: Record<string, unknown>): string {
    const change: Change = { collection, id, fields: {} };
    for (const [key, value] of Object.entries(fields)) {
      change.fields[key] = { value, ts: this.hlc.now() };
    }
    this.applyChange(change, /* local */ true);
    return id;
  }

  /** Create a new document with a generated id. */
  create(collection: string, fields: Record<string, unknown>): string {
    return this.put(collection, generateId(), fields);
  }

  /** Tombstone a document so the delete syncs like any other change. */
  remove(collection: string, id: string): void {
    const change: Change = {
      collection,
      id,
      fields: { [DELETED_FIELD]: { value: true, ts: this.hlc.now() } },
    };
    this.applyChange(change, true);
  }

  // ── sync ─────────────────────────────────────────────────────

  /** Push queued local changes and pull + merge remote ones. */
  async sync(): Promise<void> {
    if (!this.transport || this.syncing || !this.network.isOnline()) return;
    this.syncing = true;
    this.bump();
    try {
      if (this.outbox.length > 0) {
        const batch = this.outbox.slice();
        await this.transport.push(batch, this.nodeId);
        // Drop exactly what we sent (new writes may have arrived meanwhile).
        this.outbox = this.outbox.slice(batch.length);
      }
      const result = await this.transport.pull(this.cursor, this.nodeId);
      for (const change of result.changes) {
        this.applyChange(change, /* local */ false);
      }
      this.cursor = result.cursor;
      this.lastSyncedAt = Date.now();
      await this.persist();
    } finally {
      this.syncing = false;
      this.bump();
    }
  }

  getStatus(): SyncStatus {
    return {
      online: this.network.isOnline(),
      pending: this.outbox.length,
      lastSyncedAt: this.lastSyncedAt,
      syncing: this.syncing,
    };
  }

  getNetwork(): NetworkController {
    return this.network;
  }

  // ── reactivity ───────────────────────────────────────────────

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Monotonic revision — changes whenever data or status changes. */
  getRevision = (): number => this.revision;

  // ── internals ────────────────────────────────────────────────

  private applyChange(change: Change, local: boolean): void {
    let docs = this.collections.get(change.collection);
    if (!docs) {
      docs = new Map();
      this.collections.set(change.collection, docs);
    }
    const existing = docs.get(change.id) ?? {};
    docs.set(change.id, mergeDocState(existing, change.fields));

    if (local) {
      this.outbox.push(change);
    } else {
      // Keep our clock ahead of timestamps we've observed.
      const max = maxTimestamp(change.fields);
      if (max) this.hlc.receive(max);
    }

    void this.persist();
    this.bump();

    if (local && this.network.isOnline() && this.transport) {
      // Fire-and-forget push for snappy convergence.
      void this.sync();
    }
  }

  private bump(): void {
    this.revision += 1;
    this.listeners.forEach((l) => l());
  }

  private storageKey(): string {
    return `rnos:${this.ns}`;
  }

  private async persist(): Promise<void> {
    const data: PersistShape = {
      collections: {},
      outbox: this.outbox,
      cursor: this.cursor,
      lastSyncedAt: this.lastSyncedAt,
    };
    for (const [collection, docs] of this.collections) {
      data.collections[collection] = Object.fromEntries(docs);
    }
    await this.storage.setItem(this.storageKey(), JSON.stringify(data));
  }

  private async load(): Promise<void> {
    const raw = await this.storage.getItem(this.storageKey());
    if (!raw) return;
    try {
      const data = JSON.parse(raw) as PersistShape;
      let maxTs: string | undefined;
      for (const [collection, docs] of Object.entries(data.collections ?? {})) {
        const map = new Map<string, DocState>();
        for (const [id, state] of Object.entries(docs)) {
          map.set(id, state);
          const m = maxTimestamp(state);
          if (m && (!maxTs || m > maxTs)) maxTs = m;
        }
        this.collections.set(collection, map);
      }
      this.outbox = data.outbox ?? [];
      this.cursor = data.cursor ?? 0;
      this.lastSyncedAt = data.lastSyncedAt ?? null;
      this.hlc.seed(maxTs); // never reissue a timestamp we've already used
    } catch {
      // corrupt cache — start fresh
    }
  }
}

function generateNodeId(): string {
  return 'node-' + Math.random().toString(36).slice(2, 10);
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
