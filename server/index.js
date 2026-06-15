'use strict';
/**
 * Reference sync backend for react-native-sync-engine.
 *
 * Implements the two endpoints the client's HttpSyncTransport calls:
 *   POST /push   body: { nodeId, changes: Change[] }      -> { ok, cursor }
 *   GET  /pull?cursor=<n>&nodeId=<id>                      -> { changes, cursor }
 *
 * Plus, for convenience:
 *   GET  /snapshot   -> the merged "server truth" (handy for a dashboard)
 *   GET  /health     -> { ok: true }
 *
 * The server is deliberately dumb: it stores an append-only oplog and relays
 * changes by cursor. It does NOT resolve conflicts — every device merges
 * locally via the CRDT and still converges. That's why this stays ~tiny.
 *
 * Storage is an in-memory log persisted to a JSON file so it survives restarts.
 * Swap persist()/load() for Postgres/SQLite/Redis in real production.
 *
 * Zero dependencies — run with: node server/index.js
 *
 * Env vars:
 *   PORT             (default 4000)
 *   SYNC_DATA_FILE   (default ./server/sync-data.json)
 *   SYNC_AUTH_TOKEN  (optional; if set, requests must send
 *                     Authorization: Bearer <token>)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 4000);
const DATA_FILE = process.env.SYNC_DATA_FILE || path.join(__dirname, 'sync-data.json');
const AUTH_TOKEN = process.env.SYNC_AUTH_TOKEN || null;

// ── in-memory oplog (the source of truth clients pull from) ───────────────
/** @type {{ seq: number, change: any }[]} */
let log = [];
let seq = 0;

function load() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const data = JSON.parse(raw);
    log = Array.isArray(data.log) ? data.log : [];
    seq = typeof data.seq === 'number' ? data.seq : log.reduce((m, e) => Math.max(m, e.seq), 0);
    console.log(`[sync] loaded ${log.length} changes from ${DATA_FILE} (cursor=${seq})`);
  } catch {
    console.log(`[sync] starting fresh (no data file at ${DATA_FILE})`);
  }
}

function persist() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ seq, log }));
  } catch (err) {
    console.error('[sync] persist failed:', err.message);
  }
}

// ── merge logic, used only for the /snapshot dashboard view ───────────────
// Last-writer-wins per field, ordered by the HLC timestamp string. Mirrors
// src/core/lww.ts. /push and /pull do NOT need this — they relay raw changes.
function mergeField(a, b) {
  if (!a) return b;
  if (!b) return a;
  return b.ts > a.ts ? b : a; // later timestamp wins; tie keeps existing
}

function snapshot() {
  /** @type {Record<string, Record<string, any>>} */
  const state = {};
  for (const { change } of log) {
    const col = (state[change.collection] = state[change.collection] || {});
    const doc = (col[change.id] = col[change.id] || {});
    for (const [field, tagged] of Object.entries(change.fields)) {
      doc[field] = mergeField(doc[field], tagged);
    }
  }
  // Materialize: drop tombstoned docs, expose plain values.
  /** @type {Record<string, Record<string, any>>} */
  const out = {};
  for (const [col, docs] of Object.entries(state)) {
    out[col] = {};
    for (const [id, doc] of Object.entries(docs)) {
      if (doc._deleted && doc._deleted.value) continue;
      out[col][id] = { id };
      for (const [field, tagged] of Object.entries(doc)) {
        if (field === '_deleted') continue;
        out[col][id][field] = tagged.value;
      }
    }
  }
  return out;
}

// ── helpers ───────────────────────────────────────────────────────────────
function send(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(json),
  });
  res.end(json);
}

function authorized(req) {
  if (!AUTH_TOKEN) return true;
  const header = req.headers['authorization'] || '';
  return header === `Bearer ${AUTH_TOKEN}`;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 5 * 1024 * 1024) reject(new Error('payload too large'));
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error('invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

// ── request handling ────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, { ok: true, changes: log.length, cursor: seq });
  }

  if (!authorized(req)) {
    return send(res, 401, { error: 'unauthorized' });
  }

  // POST /push — append the device's changes to the oplog.
  if (req.method === 'POST' && url.pathname === '/push') {
    try {
      const body = await readBody(req);
      const changes = Array.isArray(body.changes) ? body.changes : [];
      for (const change of changes) {
        if (!change || !change.collection || !change.id || !change.fields) {
          return send(res, 400, { error: 'malformed change' });
        }
        seq += 1;
        log.push({ seq, change });
      }
      if (changes.length) persist();
      console.log(`[sync] push from ${body.nodeId || '?'}: +${changes.length} (cursor=${seq})`);
      return send(res, 200, { ok: true, cursor: seq });
    } catch (err) {
      return send(res, 400, { error: err.message });
    }
  }

  // GET /pull?cursor=<n> — return everything newer than the client's cursor.
  if (req.method === 'GET' && url.pathname === '/pull') {
    const cursor = Number(url.searchParams.get('cursor') || 0);
    const changes = log.filter((e) => e.seq > cursor).map((e) => e.change);
    return send(res, 200, { changes, cursor: seq });
  }

  // GET /snapshot — the merged server truth (dashboard / debugging).
  if (req.method === 'GET' && url.pathname === '/snapshot') {
    return send(res, 200, snapshot());
  }

  return send(res, 404, { error: 'not found' });
});

load();
server.listen(PORT, () => {
  console.log(`[sync] backend listening on http://localhost:${PORT}`);
  console.log(`[sync] endpoints: POST /push · GET /pull?cursor= · GET /snapshot · GET /health`);
  if (AUTH_TOKEN) console.log('[sync] auth: Bearer token required');
});
