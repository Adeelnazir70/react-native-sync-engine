/**
 * Tracks online/offline state and notifies listeners on change. Defaults to
 * online; call `setOnline(false)` to simulate going offline, or wire it to
 * `@react-native-community/netinfo` in a real app:
 *
 *     NetInfo.addEventListener(s => network.setOnline(!!s.isConnected));
 */
export class NetworkController {
  private online: boolean;
  private listeners = new Set<(online: boolean) => void>();

  constructor(initiallyOnline = true) {
    this.online = initiallyOnline;
  }

  isOnline(): boolean {
    return this.online;
  }

  setOnline(online: boolean): void {
    if (this.online === online) return;
    this.online = online;
    this.listeners.forEach((l) => l(online));
  }

  subscribe(listener: (online: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
