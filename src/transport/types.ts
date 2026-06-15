import { Change } from '../types';

export interface PullResult {
  changes: Change[];
  /** Opaque cursor to pass to the next pull to get only newer changes. */
  cursor: number;
}

/**
 * The contract between a device and the sync backend. The free client talks to
 * any implementation of this; the paid product is a hosted implementation (plus
 * a dashboard). `InMemorySyncServer` is a local mock for demos and tests, and
 * `HttpSyncTransport` shows how a real one is shaped.
 */
export interface SyncTransport {
  /** Upload local changes. Returns once the server has accepted them. */
  push(changes: Change[], nodeId: string): Promise<void>;
  /** Download changes newer than `cursor`. */
  pull(cursor: number, nodeId: string): Promise<PullResult>;
}
