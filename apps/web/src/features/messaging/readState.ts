import { useSyncExternalStore } from 'react';

let revision = 0;
const listeners = new Set<() => void>();
const memory = new Map<string, Record<string, string>>();
const keyFor = (userId: string) => `frameroom:messages-read:${userId}`;
const emit = () => {
  revision += 1;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key?.startsWith('frameroom:messages-read:')) emit();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
};
function read(userId: string): Record<string, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(keyFor(userId)) ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return memory.get(userId) ?? {};
    return {
      ...Object.fromEntries(Object.entries(value).filter(([, id]) => typeof id === 'string')),
      ...memory.get(userId),
    };
  } catch {
    return memory.get(userId) ?? {};
  }
}
export function markInboxItemSeen(userId: string, itemKey: string, version: string) {
  const current = read(userId);
  if (current[itemKey] === version) return;
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify({ ...current, [itemKey]: version }));
    memory.delete(userId);
  } catch {
    memory.set(userId, { ...memory.get(userId), [itemKey]: version });
  }
  emit();
}
export function useMessageReadState(userId: string | undefined) {
  useSyncExternalStore(
    subscribe,
    () => revision,
    () => 0,
  );
  return userId ? read(userId) : {};
}
