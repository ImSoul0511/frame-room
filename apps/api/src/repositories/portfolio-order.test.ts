import { describe, expect, it, vi } from 'vitest';
import { movePortfolioImage } from './catalog.js';
import type { Transaction } from './database.js';

describe('portfolio photo ordering', () => {
  it('moves the requested visible photo and persists the whole order under a lock', async () => {
    const execute = vi.fn().mockResolvedValue(undefined);
    const rows = vi.fn().mockResolvedValue([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    await movePortfolioImage(
      { execute, rows } as unknown as Transaction,
      'portfolio',
      'c',
      'earlier',
    );
    expect(execute.mock.calls[0][0]).toContain('for update');
    expect(rows.mock.calls[0][0]).toContain('not is_hidden');
    expect(execute.mock.calls[1][1]).toEqual(['portfolio', ['a', 'c', 'b']]);
  });

  it('leaves the order unchanged at the boundary', async () => {
    const execute = vi.fn().mockResolvedValue(undefined);
    const rows = vi.fn().mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
    await movePortfolioImage(
      { execute, rows } as unknown as Transaction,
      'portfolio',
      'a',
      'earlier',
    );
    expect(execute).toHaveBeenCalledTimes(1);
  });
});
