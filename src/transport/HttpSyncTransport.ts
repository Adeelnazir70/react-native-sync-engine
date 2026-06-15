import { Change } from '../types';
import { PullResult, SyncTransport } from './types';

export interface HttpSyncTransportOptions {
  /** Base URL of your sync server, e.g. https://sync.yourapp.com */
  baseUrl: string;
  /** Optional auth header value (e.g. a bearer token). */
  authToken?: string;
  fetchImpl?: typeof fetch;
}

/**
 * A minimal HTTP implementation of SyncTransport. This is the shape a real
 * (paid/hosted) backend exposes: POST /push and GET /pull?cursor=. Use it as-is
 * against a compatible server, or as a template for WebSocket transport.
 */
export class HttpSyncTransport implements SyncTransport {
  constructor(private readonly options: HttpSyncTransportOptions) {}

  async push(changes: Change[], nodeId: string): Promise<void> {
    if (changes.length === 0) return;
    await this.request('/push', {
      method: 'POST',
      body: JSON.stringify({ nodeId, changes }),
    });
  }

  async pull(cursor: number, nodeId: string): Promise<PullResult> {
    const res = await this.request(
      `/pull?cursor=${encodeURIComponent(cursor)}&nodeId=${encodeURIComponent(nodeId)}`,
      { method: 'GET' }
    );
    const data = (await res.json()) as PullResult;
    return { changes: data.changes ?? [], cursor: data.cursor ?? cursor };
  }

  private request(path: string, init: RequestInit): Promise<Response> {
    const doFetch = this.options.fetchImpl ?? fetch;
    return doFetch(this.options.baseUrl + path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(this.options.authToken ? { Authorization: `Bearer ${this.options.authToken}` } : {}),
        ...(init.headers ?? {}),
      },
    });
  }
}
