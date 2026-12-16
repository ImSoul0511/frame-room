import { describe, expect, it, vi } from 'vitest';
import type { Database, Transaction } from '../repositories/database.js';
import type { MediaService } from './media.js';
import { expireRetouchOriginals } from './maintenance.js';

const prefix = 'booking/round-2/';
const pending = {
  bookingId: 'booking',
  editRound: 2,
  selectedImageId: null,
  previewPath: prefix + 'a'.repeat(64) + '.webp',
  storagePath: prefix + 'a'.repeat(64) + '.jpg',
};
const replaced = {
  ...pending,
  selectedImageId: 'photo',
  previewPath: prefix + 'b'.repeat(64) + '.webp',
  storagePath: prefix + 'b'.repeat(64) + '.png',
};

function fixture(batch: unknown[]) {
  const rows = vi.fn().mockResolvedValueOnce([pending, replaced]).mockResolvedValueOnce(batch);
  const optional = vi.fn();
  const execute = vi.fn();
  const db: Database = {
    isConfigured: true,
    close: async () => {},
    run: (_id, fn) => fn({ rows, optional, execute } as unknown as Transaction),
  };
  const remove = vi.fn().mockResolvedValue({ error: null });
  const from = vi.fn((bucket: string) => ({ remove: (paths: string[]) => remove(bucket, paths) }));
  const media = { client: () => ({ storage: { from } }) } as unknown as MediaService;
  return { run: () => expireRetouchOriginals(db, media), remove, execute, optional, rows };
}

describe('retouch retention', () => {
  it('rechecks locked candidates and preserves a newly attached upload', async () => {
    const { run, remove, rows, execute } = fixture([]);
    await run();
    expect(rows.mock.calls[0][0]).toContain('for update of b,o skip locked');
    expect(rows.mock.calls[1][1]).toEqual([[pending.previewPath, replaced.previewPath]]);
    expect(remove).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });
  it('removes failed uploads and superseded originals but preserves review previews', async () => {
    const { run, remove, execute } = fixture([pending, replaced]);
    await run();
    expect(remove.mock.calls).toEqual([
      [
        'gallery-previews',
        [pending.previewPath, pending.previewPath.replace('.webp', '_thumb.webp')],
      ],
      ['deliveries', [pending.storagePath, replaced.storagePath]],
    ]);
    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining('delete from private.retouch_originals'),
      [[pending.storagePath, replaced.storagePath]],
    );
  });
  it('does not remove a file from a different round or booking', async () => {
    const { run, remove } = fixture([pending, { ...replaced, editRound: 3 }]);
    await expect(run()).rejects.toThrow('Unexpected retouch path');
    expect(remove).not.toHaveBeenCalled();
  });
  it.each(['storage error', 'partial removal'])(
    'retains mappings for retry after %s',
    async (failure) => {
      const { run, remove, optional, execute } = fixture([replaced]);
      if (failure === 'storage error')
        remove.mockResolvedValueOnce({ error: new Error('offline') });
      else optional.mockResolvedValueOnce({ exists: true });
      await expect(run()).rejects.toThrow('Retouch cleanup incomplete');
      expect(execute).not.toHaveBeenCalled();
    },
  );
});
