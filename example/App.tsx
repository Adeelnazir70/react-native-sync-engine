import React, { useEffect, useReducer, useRef, useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  SyncStore,
  NetworkController,
  MemoryStorage,
  InMemorySyncServer,
} from 'react-native-offline-sync';
import { DevicePanel } from './DevicePanel';

// One shared in-memory "backend" that both devices sync through.
const server = new InMemorySyncServer(150 /* ms fake latency */);

function makeDevice(nodeId: string): SyncStore {
  return new SyncStore({
    nodeId,
    storage: new MemoryStorage(),
    transport: server,
    network: new NetworkController(true),
    autoSyncIntervalMs: 3000,
    namespace: nodeId,
  });
}

export default function App() {
  const phoneRef = useRef<SyncStore | null>(null);
  const tabletRef = useRef<SyncStore | null>(null);
  if (!phoneRef.current) phoneRef.current = makeDevice('phone');
  if (!tabletRef.current) tabletRef.current = makeDevice('tablet');
  const phone = phoneRef.current;
  const tablet = tabletRef.current;

  const [ready, setReady] = useState(false);
  const [, forceUpdate] = useReducer((n) => n + 1, 0);

  useEffect(() => {
    let mounted = true;
    (async () => {
      await phone.init();
      await tablet.init();
      // Seed a shared starting list (only if the server is empty).
      const seeded = Object.keys(server.snapshot().todos ?? {}).length > 0;
      if (!seeded) {
        phone.create('todos', { title: 'Buy groceries', done: false });
        phone.create('todos', { title: 'Ship the demo', done: false });
        await phone.sync();
        await tablet.sync();
      }
      if (mounted) setReady(true);
    })();

    // Re-render the "server truth" panel whenever either device changes.
    const unsub1 = phone.subscribe(forceUpdate);
    const unsub2 = tablet.subscribe(forceUpdate);
    return () => {
      mounted = false;
      unsub1();
      unsub2();
      phone.dispose();
      tablet.dispose();
    };
  }, [phone, tablet]);

  const serverTodos = server.snapshot().todos ?? {};

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.h1}>Offline Sync</Text>
        <Text style={styles.sub}>
          Two devices, one shared backend. Edits made offline merge conflict-free when they reconnect.
        </Text>

        <View style={styles.tip}>
          <Text style={styles.tipText}>
            Try it: switch both <Text style={styles.b}>Offline</Text>. On Phone, rename a task; on Tablet,
            tick the same task done. Switch both back <Text style={styles.b}>Online</Text> — the rename AND the
            tick both survive, because fields merge independently.
          </Text>
        </View>

        {!ready ? (
          <Text style={styles.loading}>Starting devices…</Text>
        ) : (
          <>
            <DevicePanel store={phone} name="📱 Phone" accent="#38BDF8" />
            <DevicePanel store={tablet} name="💻 Tablet" accent="#A78BFA" />

            <View style={styles.serverCard}>
              <Text style={styles.serverTitle}>☁️ Server truth (merged)</Text>
              {Object.keys(serverTodos).length === 0 && <Text style={styles.serverEmpty}>empty</Text>}
              {Object.entries(serverTodos).map(([id, fields]) => {
                const f = fields as { title?: string; done?: boolean; _deleted?: boolean };
                if (f._deleted) return null;
                return (
                  <Text key={id} style={styles.serverRow}>
                    {f.done ? '☑' : '☐'} {f.title}
                  </Text>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0B1020' },
  content: { padding: 16, paddingBottom: 40 },
  h1: { color: '#F5F7FF', fontSize: 28, fontWeight: '800' },
  sub: { color: '#8B93A7', fontSize: 13, marginTop: 4, marginBottom: 14, lineHeight: 18 },
  tip: {
    backgroundColor: '#151B2E',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    borderLeftWidth: 3,
    borderLeftColor: '#38BDF8',
  },
  tipText: { color: '#C7CEDA', fontSize: 12.5, lineHeight: 18 },
  b: { color: '#F5F7FF', fontWeight: '800' },
  loading: { color: '#8B93A7', textAlign: 'center', marginTop: 40 },
  serverCard: {
    backgroundColor: '#0E1426',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#222A40',
    padding: 14,
    marginTop: 2,
  },
  serverTitle: { color: '#F5F7FF', fontSize: 15, fontWeight: '700', marginBottom: 8 },
  serverEmpty: { color: '#64748B', fontStyle: 'italic' },
  serverRow: { color: '#C7CEDA', fontSize: 14, paddingVertical: 3 },
});
