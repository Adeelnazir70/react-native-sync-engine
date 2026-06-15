import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SyncStore, useCollection, useSyncStatus, Doc } from 'react-native-offline-sync';

interface Todo extends Doc {
  title: string;
  done: boolean;
}

export function DevicePanel({ store, name, accent }: { store: SyncStore; name: string; accent: string }) {
  const todos = useCollection<Todo>('todos', { store, sort: (a, b) => (a.id < b.id ? -1 : 1) });
  const status = useSyncStatus(store);

  return (
    <View style={[styles.card, { borderColor: status.online ? accent : '#3A3F52' }]}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={[styles.dot, { backgroundColor: status.online ? '#34D399' : '#64748B' }]} />
          <Text style={styles.name}>{name}</Text>
          {status.pending > 0 && (
            <View style={styles.pending}>
              <Text style={styles.pendingText}>{status.pending} queued</Text>
            </View>
          )}
          {status.syncing && <Text style={styles.syncing}>syncing…</Text>}
        </View>
        <View style={styles.headerRight}>
          <Text style={styles.online}>{status.online ? 'Online' : 'Offline'}</Text>
          <Switch
            value={status.online}
            onValueChange={(v) => store.getNetwork().setOnline(v)}
            trackColor={{ true: accent, false: '#3A3F52' }}
          />
        </View>
      </View>

      {todos.length === 0 && <Text style={styles.empty}>No tasks yet.</Text>}
      {todos.map((todo) => (
        <TodoRow key={todo.id} store={store} todo={todo} accent={accent} />
      ))}

      <TouchableOpacity
        style={[styles.addBtn, { backgroundColor: accent }]}
        onPress={() => store.create('todos', { title: 'New task', done: false })}
      >
        <Text style={styles.addText}>+ Add task</Text>
      </TouchableOpacity>
    </View>
  );
}

function TodoRow({ store, todo, accent }: { store: SyncStore; todo: Todo; accent: string }) {
  const [text, setText] = useState(todo.title);
  const focused = useRef(false);

  // Reflect incoming remote edits to the title when we're not editing.
  useEffect(() => {
    if (!focused.current) setText(todo.title);
  }, [todo.title]);

  return (
    <View style={styles.row}>
      <TouchableOpacity
        onPress={() => store.put('todos', todo.id, { done: !todo.done })}
        style={[styles.checkbox, { borderColor: accent, backgroundColor: todo.done ? accent : 'transparent' }]}
      >
        {todo.done && <Text style={styles.check}>✓</Text>}
      </TouchableOpacity>

      <TextInput
        value={text}
        onChangeText={setText}
        onFocus={() => (focused.current = true)}
        onEndEditing={() => {
          focused.current = false;
          if (text !== todo.title) store.put('todos', todo.id, { title: text });
        }}
        style={[styles.title, todo.done && styles.titleDone]}
        placeholderTextColor="#64748B"
      />

      <TouchableOpacity onPress={() => store.remove('todos', todo.id)} style={styles.delete}>
        <Text style={styles.deleteText}>🗑️</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#151B2E',
    borderRadius: 16,
    borderWidth: 2,
    padding: 12,
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  name: { color: '#F5F7FF', fontSize: 16, fontWeight: '700' },
  pending: {
    marginLeft: 8,
    backgroundColor: '#7C3AED33',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  pendingText: { color: '#C4B5FD', fontSize: 11, fontWeight: '700' },
  syncing: { color: '#8B93A7', fontSize: 11, marginLeft: 8 },
  online: { color: '#8B93A7', fontSize: 12, marginRight: 6 },
  empty: { color: '#64748B', fontStyle: 'italic', paddingVertical: 8, paddingHorizontal: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5 },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  check: { color: '#0B1020', fontSize: 14, fontWeight: '900' },
  title: {
    flex: 1,
    color: '#F5F7FF',
    fontSize: 15,
    paddingVertical: 4,
  },
  titleDone: { textDecorationLine: 'line-through', color: '#64748B' },
  delete: { paddingHorizontal: 6 },
  deleteText: { fontSize: 15 },
  addBtn: {
    marginTop: 10,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  addText: { color: '#0B1020', fontWeight: '800', fontSize: 14 },
});
