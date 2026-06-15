/** Core data types for the offline-first sync engine. */

/**
 * A Hybrid Logical Clock timestamp, encoded as a lexicographically-sortable
 * string: "<wallMillis>:<counter>:<nodeId>". Bigger string = later in causal
 * order. Used to resolve conflicts deterministically across devices.
 */
export type Timestamp = string;

/** A single field's value tagged with the timestamp at which it was written. */
export interface TaggedValue {
  value: unknown;
  ts: Timestamp;
}

/**
 * The internal CRDT state of one document: a map of field name → tagged value.
 * Includes the reserved `_deleted` field (a tombstone) so deletes merge too.
 */
export interface DocState {
  [field: string]: TaggedValue;
}

/** A materialized document handed back to the app (plain values + id). */
export interface Doc {
  id: string;
  [field: string]: unknown;
}

/** A change to one document — the unit that travels between devices. */
export interface Change {
  collection: string;
  id: string;
  /** Only the fields that changed, each with its write timestamp. */
  fields: DocState;
}

/** Snapshot of where sync stands, for status UIs. */
export interface SyncStatus {
  online: boolean;
  /** Number of local changes waiting to be pushed. */
  pending: number;
  /** ms-since-epoch of the last successful sync, or null. */
  lastSyncedAt: number | null;
  syncing: boolean;
}

export const DELETED_FIELD = '_deleted';
