import { Change } from '../types';
import { mergeDocState } from '../core/lww';
import { PullResult, SyncTransport } from './types';

interface LogEntry {
  seq: number;
  change: Change;
}

/**
 * A fake sync server that lives in memory, in-process. Multiple `SyncStore`
 * instances can share ONE of these to simulate several devices syncing through
 * a backend — perfect for demos, tests, and local development with no network.
 *
 * It keeps an authoritative merged state (so you can inspect the "truth") plus
 * an append-only oplog that clients pull from by cursor. Swap it for a real
 * `SyncTransport` (HTTP/WebSocket) in production.
 */
export class InMemorySyncServer implements SyncTransport {
  private log: LogEntry[] = [];
  private seq = 0;
  private state = new Map<string, Map<string, ReturnType<typeof mergeDocState>>>();
  /** Optional artificial latency (ms) to make the demo feel real. */
  constructor(private readonly latencyMs = 0) {}

  async push(changes: Change[], _nodeId: string): Promise<void> {
    await this.delay();
    for (const change of changes) {
      this.seq += 1;
      this.log.push({ seq: this.seq, change });
      this.applyToState(change);
    }
  }

  async pull(cursor: number, _nodeId: string): Promise<PullResult> {
    await this.delay();
    const changes = this.log.filter((e) => e.seq > cursor).map((e) => e.change);
    return { changes, cursor: this.seq };
  }

  /** Inspect the server's merged truth — handy for a dashboard view. */
  snapshot(): Record<string, Record<string, unknown>> {
    const out: Record<string, Record<string, unknown>> = {};
    for (const [collection, docs] of this.state) {
      out[collection] = {};
      for (const [id, docState] of docs) {
        out[collection][id] = Object.fromEntries(
          Object.entries(docState).map(([k, v]) => [k, v.value])
        );
      }
    }
    return out;
  }

  private applyToState(change: Change): void {
    let collection = this.state.get(change.collection);
    if (!collection) {
      collection = new Map();
      this.state.set(change.collection, collection);
    }
    const existing = collection.get(change.id) ?? {};
    collection.set(change.id, mergeDocState(existing, change.fields));
  }

  private delay(): Promise<void> {
    if (this.latencyMs <= 0) return Promise.resolve();
    return new Promise((resolve) => setTimeout(resolve, this.latencyMs));
  }
}
