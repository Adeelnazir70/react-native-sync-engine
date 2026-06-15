'use strict';
// End-to-end: SyncStore + InMemorySyncServer + MemoryStorage.
// Covers the offline-queue-then-merge lifecycle and persistence across restarts.
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  SyncStore,
  InMemorySyncServer,
  MemoryStorage,
  NetworkController,
} = require('../dist/index.js');

const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));

function makeDevice(nodeId, server, network, storage) {
  return new SyncStore({
    nodeId,
    storage: storage ?? new MemoryStorage(),
    transport: server,
    network,
    autoSyncIntervalMs: 0, // drive sync manually for determinism
    namespace: nodeId,
  });
}

// Gossip a few rounds so every device pushes its outbox and pulls others'.
async function converge(...stores) {
  for (let round = 0; round < 4; round++) {
    for (const s of stores) await s.sync();
  }
}

test('offline writes queue in the outbox and flush on reconnect', async () => {
  const server = new InMemorySyncServer(0);
  const net = new NetworkController(false); // start offline
  const store = makeDevice('a', server, net);
  await store.init();

  store.create('todos', { title: 'Buy milk', done: false });
  assert.equal(store.getStatus().online, false);
  assert.equal(store.getStatus().pending, 1);
  assert.equal(Object.keys(server.snapshot().todos ?? {}).length, 0, 'nothing reaches server while offline');

  net.setOnline(true);
  await converge(store);

  assert.equal(store.getStatus().pending, 0, 'outbox drained after reconnect');
  const onServer = Object.values(server.snapshot().todos ?? {});
  assert.equal(onServer.length, 1);
  assert.equal(onServer[0].title, 'Buy milk');
  store.dispose();
});

test('two devices: offline edits to DIFFERENT fields both survive', async () => {
  const server = new InMemorySyncServer(0);
  const netA = new NetworkController(true);
  const netB = new NetworkController(true);
  const phone = makeDevice('phone', server, netA);
  const tablet = makeDevice('tablet', server, netB);
  await phone.init();
  await tablet.init();

  // Seed a shared task and propagate to both.
  const id = phone.create('todos', { title: 'Task', done: false });
  await converge(phone, tablet);
  assert.ok(tablet.get('todos', id), 'tablet received the seeded task');

  // Go offline and edit different fields.
  netA.setOnline(false);
  netB.setOnline(false);
  phone.put('todos', id, { title: 'Buy milk' });
  tablet.put('todos', id, { done: true });

  // Reconnect and merge.
  netA.setOnline(true);
  netB.setOnline(true);
  await converge(phone, tablet);

  for (const [who, store] of [['phone', phone], ['tablet', tablet]]) {
    const doc = store.get('todos', id);
    assert.equal(doc.title, 'Buy milk', `${who} kept the rename`);
    assert.equal(doc.done, true, `${who} kept the tick`);
  }
  phone.dispose();
  tablet.dispose();
});

test('two devices: offline edits to the SAME field resolve to the later write on both', async () => {
  const server = new InMemorySyncServer(0);
  const netA = new NetworkController(true);
  const netB = new NetworkController(true);
  const phone = makeDevice('phone', server, netA);
  const tablet = makeDevice('tablet', server, netB);
  await phone.init();
  await tablet.init();

  const id = phone.create('todos', { title: 'original' });
  await converge(phone, tablet);

  netA.setOnline(false);
  netB.setOnline(false);
  phone.put('todos', id, { title: 'phone-edit' });
  await tick(20); // ensure the tablet's write has a strictly later wall-clock
  tablet.put('todos', id, { title: 'tablet-edit' });

  netA.setOnline(true);
  netB.setOnline(true);
  await converge(phone, tablet);

  assert.equal(phone.get('todos', id).title, 'tablet-edit');
  assert.equal(tablet.get('todos', id).title, 'tablet-edit');
  phone.dispose();
  tablet.dispose();
});

test('data and outbox persist across a restart', async () => {
  const storage = new MemoryStorage();
  const net = new NetworkController(false);
  const first = makeDevice('a', new InMemorySyncServer(0), net, storage);
  await first.init();
  first.create('todos', { title: 'persisted' });
  await tick(20); // let the background persist() flush
  first.dispose();

  // Fresh store, same storage + namespace — should rehydrate.
  const second = makeDevice('a', new InMemorySyncServer(0), new NetworkController(false), storage);
  await second.init();
  const todos = second.getAll('todos');
  assert.equal(todos.length, 1);
  assert.equal(todos[0].title, 'persisted');
  assert.equal(second.getStatus().pending, 1, 'unsent change still queued after restart');
  second.dispose();
});
