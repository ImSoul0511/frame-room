import { expect, it, vi } from 'vitest';
import { softDeleteService } from './catalog.js';
import type { Transaction } from './database.js';

it('retires only the selected offering, leaving agreements, price snapshots and add-on links untouched', async () => {
  const execute = vi.fn();
  const tx: Transaction = { execute, rows: vi.fn(), one: vi.fn(), optional: vi.fn() };
  await softDeleteService(tx, 'retired');
  expect(execute).toHaveBeenCalledTimes(1);
  const [sql, values] = execute.mock.calls[0];
  expect(values).toEqual(['retired']);
  expect(sql).toMatch(
    /^update services set deleted_at = now\(\), is_active = false, updated_at = now\(\) where id = \$1$/i,
  );
  expect(tx.one).not.toHaveBeenCalled();
  expect(tx.rows).not.toHaveBeenCalled();
  expect(tx.optional).not.toHaveBeenCalled();
});
