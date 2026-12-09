import { useSyncExternalStore } from 'react';

export type ThemeMode = 'light' | 'dark';
export const THEME_KEY = 'frameroom.theme';

type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>;

function applyDocumentTheme(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = mode;
  document.documentElement.style.colorScheme = mode;
}

export function createThemeStore(storage?: PreferenceStorage) {
  let theme: ThemeMode = 'light';
  try {
    const saved = storage?.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') theme = saved;
  } catch {
    /* Storage may be disabled by the browser. */
  }
  applyDocumentTheme(theme);

  const listeners = new Set<() => void>();
  const setTheme = (next: ThemeMode) => {
    if (next !== 'light' && next !== 'dark') return;
    if (next === theme) return;
    theme = next;
    applyDocumentTheme(next);
    try {
      storage?.setItem(THEME_KEY, next);
    } catch {
      /* The selection still works for this session. */
    }
    for (const listener of listeners) listener();
  };

  return {
    getSnapshot: () => theme,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setTheme,
    toggleTheme() {
      setTheme(theme === 'dark' ? 'light' : 'dark');
    },
  };
}

let browserStorage: Storage | undefined;
try {
  if (typeof window !== 'undefined') browserStorage = window.localStorage;
} catch {
  /* Use the default when browser storage is blocked. */
}

export const themeStore = createThemeStore(browserStorage);
export const getTheme = themeStore.getSnapshot;

export function useTheme() {
  const theme = useSyncExternalStore(
    themeStore.subscribe,
    themeStore.getSnapshot,
    (): ThemeMode => 'light',
  );
  return {
    theme,
    isDark: theme === 'dark',
    setTheme: themeStore.setTheme,
    toggleTheme: themeStore.toggleTheme,
  };
}
