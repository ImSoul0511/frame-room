import { describe, expect, it, vi } from 'vitest';
import type { Transaction } from '../repositories/database.js';
import { ApiError } from '../lib/errors.js';
import { findStudioTeam, readConversation, sendQuote } from './conversations.js';

function transaction() {
  return { one: vi.fn(), optional: vi.fn(), rows: vi.fn(), execute: vi.fn() };
}

describe('studio work conversations', () => {
  it('uses the existing group lookup for missing or inaccessible groups', async () => {
    const tx = transaction();
    tx.one.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'not_found'));
    await expect(findStudioTeam(tx as Transaction, 'studio')).rejects.toMatchObject({
      status: 404,
    });
    expect(tx.one).toHaveBeenCalledTimes(1);
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('reads the existing group using the current studio membership policy', async () => {
    const tx = transaction();
    tx.one.mockResolvedValueOnce({ id: 'group' });
    await expect(findStudioTeam(tx as Transaction, 'studio')).resolves.toEqual({
      id: 'group',
    });
    expect(tx.one).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(
        /^select id from conversations\s+where studio_id=\$1 and kind='studio_team' and private\.can_read_conversation\(id\)$/,
      ),
      ['studio'],
    );
  });

  it('rejects message access once database membership permission is revoked', async () => {
    const tx = transaction();
    tx.one.mockResolvedValueOnce({ allowed: false });
    await expect(readConversation(tx as Transaction, 'group')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('requires a customer conversation before a quote can be created', async () => {
    const tx = transaction();
    tx.one.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'not_found'));
    await expect(
      sendQuote(tx as Transaction, 'group', 'manager', {} as never),
    ).rejects.toMatchObject({ status: 404 });
    expect(tx.one).toHaveBeenCalledWith(expect.stringContaining("kind='client'"), ['group']);
    expect(tx.one).toHaveBeenCalledTimes(1);
  });
});
