'use strict';
// CRDT merge properties — the conflict-free guarantee the README advertises.
// Run with: npm test  (builds to dist/, then `node --test`).
const test = require('node:test');
const assert = require('node:assert/strict');

const { mergeField, mergeDocState, materialize } = require('../dist/index.js');

// Build a lexicographically-comparable timestamp; bigger n = later write.
const t = (n, node = 'a') => `${String(n).padStart(15, '0')}:00000:${node}`;
const tv = (value, n, node) => ({ value, ts: t(n, node) });

test('mergeField keeps the later timestamp (last-writer-wins)', () => {
  const older = tv('old', 1);
  const newer = tv('new', 2);
  assert.deepEqual(mergeField(older, newer), newer);
  assert.deepEqual(mergeField(newer, older), newer);
});

test('mergeField is defined when one side is missing', () => {
  const v = tv('x', 1);
  assert.deepEqual(mergeField(undefined, v), v);
  assert.deepEqual(mergeField(v, undefined), v);
  assert.equal(mergeField(undefined, undefined), undefined);
});

test('merging different fields keeps BOTH edits (no lost update)', () => {
  // Device 1 renamed; device 2 ticked done — different fields, offline.
  const phone = { title: tv('Buy milk', 5) };
  const tablet = { done: tv(true, 6) };
  const merged = mergeDocState(phone, tablet);
  assert.deepEqual(materialize('1', merged), { id: '1', title: 'Buy milk', done: true });
});

test('merging the same field is deterministic LWW on every device', () => {
  const a = { title: tv('A', 10) };
  const b = { title: tv('B', 11) };
  // Order of merge must not matter — both converge to the later write.
  assert.deepEqual(mergeDocState(a, b), mergeDocState(b, a));
  assert.equal(materialize('1', mergeDocState(a, b)).title, 'B');
});

test('merge is commutative: merge(a,b) === merge(b,a)', () => {
  const a = { title: tv('A', 3), color: tv('red', 7) };
  const b = { title: tv('B', 9), done: tv(true, 2) };
  assert.deepEqual(mergeDocState(a, b), mergeDocState(b, a));
});

test('merge is associative: merge(merge(a,b),c) === merge(a,merge(b,c))', () => {
  const a = { x: tv(1, 1), y: tv('a', 4) };
  const b = { x: tv(2, 5), z: tv(true, 3) };
  const c = { y: tv('c', 9), x: tv(3, 2) };
  const left = mergeDocState(mergeDocState(a, b), c);
  const right = mergeDocState(a, mergeDocState(b, c));
  assert.deepEqual(left, right);
});

test('merge is idempotent: merge(a,a) === a', () => {
  const a = { title: tv('A', 3), done: tv(false, 4) };
  assert.deepEqual(mergeDocState(a, a), a);
});

test('deletes are tombstones that merge like any field', () => {
  const live = { title: tv('Task', 1) };
  const deleted = mergeDocState(live, { _deleted: tv(true, 2) });
  assert.equal(materialize('1', deleted), null);

  // A later edit to a different field does not resurrect a newer delete.
  const stillDeleted = mergeDocState(deleted, { title: tv('Edited', 2) });
  assert.equal(materialize('1', stillDeleted), null);
});
