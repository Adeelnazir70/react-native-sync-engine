# Reference sync backend

A minimal, **zero-dependency** server that implements the contract
`react-native-sync-engine`'s `HttpSyncTransport` expects. Use it for local
development, self-hosting, or as the starting point for your own backend.

> This server is **not** part of the published npm package — it's a companion
> reference implementation. In production you'd back it with a real database
> and your own auth.

## Run it

```bash
cd server
npm start            # node index.js → http://localhost:4000
```

Environment variables:

| Var | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | Port to listen on |
| `SYNC_DATA_FILE` | `./server/sync-data.json` | Where the oplog is persisted |
| `SYNC_AUTH_TOKEN` | _(none)_ | If set, requests must send `Authorization: Bearer <token>` |

## Point the app at it

```tsx
import { SyncStore, HttpSyncTransport } from 'react-native-sync-engine';
import { AsyncStorageAdapter } from 'react-native-sync-engine/async-storage';

const store = new SyncStore({
  storage: new AsyncStorageAdapter(),
  transport: new HttpSyncTransport({
    baseUrl: 'http://localhost:4000',   // your machine's LAN IP from a real device
    authToken,                          // only if SYNC_AUTH_TOKEN is set
  }),
});
store.init();
```

> On a physical device, `localhost` points at the phone, not your computer —
> use your machine's LAN IP (e.g. `http://192.168.1.42:4000`).

## The contract

| Method | Path | Body / Query | Returns |
|---|---|---|---|
| `POST` | `/push` | `{ nodeId, changes: Change[] }` | `{ ok, cursor }` |
| `GET` | `/pull` | `?cursor=<n>&nodeId=<id>` | `{ changes: Change[], cursor }` |
| `GET` | `/snapshot` | — | merged "server truth" (dashboard/debug) |
| `GET` | `/health` | — | `{ ok, changes, cursor }` |

The server keeps an **append-only oplog**. `/pull` returns every change with a
sequence number greater than the client's `cursor`, and reports the new cursor.
It does **not** merge or resolve conflicts — each device merges locally via the
CRDT and they all converge. That's what keeps this backend tiny.

## Going to production

Replace the in-memory `log` + JSON-file persistence with a real store
(Postgres, SQLite, Redis…), add per-user/tenant scoping to `/push` and `/pull`,
and put real authentication in front. The endpoint shapes stay the same.
