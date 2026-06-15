# Changelog

All notable changes to this project are documented here. This project adheres
to [Semantic Versioning](https://semver.org/).

## 0.1.0

Initial release.

- **`SyncStore`** — local-first store with instant reads/writes, an outbox, and
  a background sync loop.
- **Conflict-free merge** — CRDT (last-writer-wins per field, ordered by a
  Hybrid Logical Clock); commutative, associative, idempotent.
- **React hooks** — `SyncProvider`, `useCollection`, `useDocument`,
  `useSyncStatus` (requires React 18+).
- **Pluggable persistence** — `MemoryStorage` and `AsyncStorageAdapter`
  (separate `react-native-sync-engine/async-storage` entry point).
- **Transports** — `InMemorySyncServer` (mock for demos/tests) and
  `HttpSyncTransport` (real backend via `POST /push` + `GET /pull`).
- **Reference backend** — zero-dependency server in [`server/`](./server).
- 16 tests covering the CRDT properties and the offline → reconnect → merge
  lifecycle.
