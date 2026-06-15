'use strict';
// Hybrid Logical Clock — must produce strictly increasing, comparable timestamps
// even across rapid calls and when absorbing remote clocks.
const test = require('node:test');
const assert = require('node:assert/strict');

const { HLC, compareTs } = require('../dist/index.js');

test('now() is strictly monotonic across rapid calls', () => {
  const clock = new HLC('node-a');
  let prev = clock.now();
  for (let i = 0; i < 1000; i++) {
    const next = clock.now();
    assert.equal(compareTs(next, prev) > 0, true, `tick ${i} did not advance`);
    prev = next;
  }
});

test('receive() advances the clock past a remote timestamp', () => {
  const clock = new HLC('node-a');
  const future = `999999999999999:00000:node-b`; // far ahead
  clock.receive(future);
  const local = clock.now();
  assert.equal(compareTs(local, future) > 0, true, 'local clock must overtake remote');
});

test('compareTs orders timestamps lexicographically', () => {
  assert.equal(compareTs('a', 'b') < 0, true);
  assert.equal(compareTs('b', 'a') > 0, true);
  assert.equal(compareTs('a', 'a'), 0);
});

test('seed() restores the clock so it never reissues an old timestamp', () => {
  const clock = new HLC('node-a');
  const seen = `888888888888888:00042:node-b`;
  clock.seed(seen);
  assert.equal(compareTs(clock.now(), seen) > 0, true);
});
