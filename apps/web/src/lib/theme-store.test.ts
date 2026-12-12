import { describe, expect, it, vi } from 'vitest';
import { createThemeStore, THEME_KEY } from './theme-store';

describe('theme preference', () => {
  it('defaults to light mode without a saved preference', () => {
    expect(createThemeStore().getSnapshot()).toBe('light');
  });

  it('restores dark mode, toggles cleanly, and persists changes', () => {
    const storage = { getItem: vi.fn(() => 'dark'), setItem: vi.fn() };
    const store = createThemeStore(storage);
    const changed = vi.fn();
    const unsubscribe = store.subscribe(changed);

    expect(store.getSnapshot()).toBe('dark');
    store.toggleTheme();
    expect(store.getSnapshot()).toBe('light');
    expect(storage.setItem).toHaveBeenCalledWith(THEME_KEY, 'light');
    expect(changed).toHaveBeenCalledTimes(1);

    unsubscribe();
    store.setTheme('dark');
    expect(store.getSnapshot()).toBe('dark');
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('handles invalid saved values and blocked storage gracefully', () => {
    expect(createThemeStore({ getItem: () => 'sepia', setItem: vi.fn() }).getSnapshot()).toBe(
      'light',
    );
    const store = createThemeStore({
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(store.getSnapshot()).toBe('light');
    store.setTheme('dark');
    expect(store.getSnapshot()).toBe('dark');
  });
});
