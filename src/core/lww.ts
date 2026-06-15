import { DocState, Doc, DELETED_FIELD, TaggedValue, Timestamp } from '../types';
import { compareTs } from './hlc';

/**
 * Last-Writer-Wins field merge — the heart of the conflict-free guarantee.
 *
 * Merging is done per FIELD, not per document, using HLC timestamps. So when
 * two devices edit *different* fields of the same record offline, BOTH edits
 * survive. When they edit the *same* field, the one with the greater timestamp
 * wins — deterministically, on every device, in any order. This makes merges
 * commutative, associative, and idempotent (a CRDT).
 */
export function mergeField(a: TaggedValue | undefined, b: TaggedValue | undefined): TaggedValue | undefined {
  if (!a) return b;
  if (!b) return a;
  const cmp = compareTs(a.ts, b.ts);
  // On an exact timestamp tie the values are identical by construction (the
  // nodeId is part of the ts), so either is fine.
  return cmp >= 0 ? a : b;
}

/** Merge two document states field-by-field into a new state. */
export function mergeDocState(a: DocState, b: DocState): DocState {
  const out: DocState = { ...a };
  for (const field of Object.keys(b)) {
    const merged = mergeField(out[field], b[field]);
    if (merged) out[field] = merged;
  }
  return out;
}

/** True when a document's tombstone is set. */
export function isDeleted(state: DocState): boolean {
  return state[DELETED_FIELD]?.value === true;
}

/** Turn internal CRDT state into a plain document, or null if deleted. */
export function materialize(id: string, state: DocState): Doc | null {
  if (isDeleted(state)) return null;
  const doc: Doc = { id };
  for (const field of Object.keys(state)) {
    if (field === DELETED_FIELD) continue;
    doc[field] = state[field].value;
  }
  return doc;
}

/** The largest timestamp present in a document state (for clock seeding). */
export function maxTimestamp(state: DocState): Timestamp | undefined {
  let max: Timestamp | undefined;
  for (const field of Object.keys(state)) {
    const ts = state[field].ts;
    if (!max || compareTs(ts, max) > 0) max = ts;
  }
  return max;
}
