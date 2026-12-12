import { useSyncExternalStore } from 'react';
import { hotSingleton } from '../../lib/hot-singleton';

export interface AssistantSource {
  title: string;
  source: string;
  routes: string[];
}

interface BubbleMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  sentAt?: number;
  sources?: AssistantSource[];
}

const storageKey = 'frameroom.assistant.messages';

function loadMessages(): BubbleMessage[] {
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BubbleMessage =>
        item &&
        typeof item.id === 'string' &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string',
    );
  } catch {
    return [];
  }
}

const history = hotSingleton(import.meta.hot?.data, 'assistant-history', () => ({
  snapshot: { messages: loadMessages(), pending: false },
  listeners: new Set<() => void>(),
}));

function subscribe(listener: () => void) {
  history.listeners.add(listener);
  return () => {
    history.listeners.delete(listener);
  };
}

export function useAssistantHistory() {
  return useSyncExternalStore(subscribe, () => history.snapshot);
}

export function updateAssistantHistory(
  update: (snapshot: typeof history.snapshot) => typeof history.snapshot,
) {
  history.snapshot = update(history.snapshot);
  const saved = history.snapshot.messages.filter((message) => message.role !== 'error').slice(-40);
  try {
    if (saved.length) window.sessionStorage.setItem(storageKey, JSON.stringify(saved));
    else window.sessionStorage.removeItem(storageKey);
  } catch {
    /* Session storage may be unavailable. */
  }
  history.listeners.forEach((listener) => listener());
}
