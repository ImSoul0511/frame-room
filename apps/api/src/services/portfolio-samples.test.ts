import { describe, it, expect, vi } from 'vitest';
import type { Transaction } from '../repositories/database.js';
import { changeSample, listSampleBookings, portfolioSamples } from './portfolio-samples.js';
import type { Booking } from '@frameroom/shared';

function fixture(last?: string, attended = true) {
  const tx = {
    one: vi
      .fn()
      .mockResolvedValueOnce({ allowed: true })
      .mockResolvedValueOnce({
        id: 'b',
        clientId: 'client',
        status: 'completed',
        photographerId: 'p',
      })
      .mockResolvedValueOnce({ storagePath: 'b/image.jpg', mimeType: 'image/jpeg' })
      .mockResolvedValue({ allowed: true }),
    optional: vi.fn(async (sql: string) =>
      sql.includes('from photographers')
        ? attended
          ? { id: 'p' }
          : undefined
        : last
          ? { status: last }
          : undefined,
    ),
    rows: vi.fn().mockResolvedValue([]),
    execute: vi.fn(),
  };
  const services = {
    media: { download: vi.fn(), upload: vi.fn() },
    stage: vi.fn(),
    verify: vi.fn(),
  };
  const act = (actor: string, input: Parameters<typeof changeSample>[4]) =>
    changeSample(tx as unknown as Transaction, 'b', 'image', actor, input, services);
  return { act, tx, services };
}
describe('portfolio permissions', () => {
  it('scopes history and photo counts to participating photographers and eligible files', async () => {
    const { tx } = fixture();
    await listSampleBookings(tx as unknown as Transaction, 'provider');
    const [sql, args] = tx.rows.mock.calls[0];
    expect(args).toEqual(['provider']);
    for (const condition of [
      "b.status='completed'",
      'private.can_read_booking(b.id)',
      'private.provider_side(b.id)',
      'booking_attendance',
      "e.details->>'photographerId'=p.id::text",
      "e.event='portfolio_sample'",
      'e.created_at desc,e.id desc',
      'd.drive_url is null',
      "d.mime_type in ('image/jpeg','image/png','image/webp')",
      'd.selection_round=',
    ])
      expect(sql).toContain(condition);
    expect(sql).not.toContain('storage_path');
  });
  it('withholds per-photo details from former assignees and non-participating managers', async () => {
    const { tx } = fixture(undefined, false);
    const db = tx as unknown as Transaction;
    const booking = { id: 'b', clientId: 'client', photographerId: null } as Booking;
    await expect(portfolioSamples(db, booking, 'former', false)).resolves.toBeNull();
    await expect(portfolioSamples(db, booking, 'manager', true)).resolves.toBeNull();
    expect(tx.rows).not.toHaveBeenCalled();
    await expect(portfolioSamples(db, booking, 'client', false)).resolves.toEqual({ requests: [] });
    expect(tx.rows).toHaveBeenCalledWith(expect.any(String), ['b', null, true]);
  });
  it.each(['pending', 'approved', 'declined', 'copied'])(
    'blocks repeated requests after %s',
    async (state) => {
      const { act, tx } = fixture(state);
      await expect(act('provider', { action: 'request' })).rejects.toMatchObject({
        status: 409,
        reason: 'stale_version',
      });
      expect(tx.execute).not.toHaveBeenCalled();
    },
  );
  it('blocks self-requests and nonparticipants before any write', async () => {
    await expect(fixture().act('client', { action: 'request' })).rejects.toMatchObject({
      status: 403,
    });
    const { act, tx } = fixture(undefined, false);
    await expect(act('manager', { action: 'request' })).rejects.toMatchObject({ status: 403 });
    expect(tx.execute).not.toHaveBeenCalled();
  });
  it('records the requesting photographer and the delivered image', async () => {
    const { act, tx } = fixture();
    await expect(act('provider', { action: 'request' })).resolves.toEqual({ status: 'pending' });
    expect(tx.execute.mock.calls[0][1].slice(0, 3)).toEqual(['b', 'provider', 'portfolio_sample']);
    expect(JSON.parse(tx.execute.mock.calls[0][1][3])).toEqual({
      deliveryId: 'image',
      photographerId: 'p',
      status: 'pending',
    });
  });
  it('allows only the client to decide a pending request', async () => {
    await expect(
      fixture('pending').act('provider', { action: 'approve', photographerId: 'p' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      fixture('pending').act('client', { action: 'approve', photographerId: 'p' }),
    ).resolves.toEqual({ status: 'approved' });
    await expect(
      fixture('pending').act('client', { action: 'decline', photographerId: 'p' }),
    ).resolves.toEqual({ status: 'declined' });
    await expect(
      fixture().act('client', { action: 'approve', photographerId: 'p' }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it.each([undefined, 'pending', 'declined', 'copied'])(
    'blocks copying when the decision is %s',
    async (status) => {
      const { act, services } = fixture(status);
      await expect(act('provider', { action: 'copy', portfolioId: 'draft' })).rejects.toMatchObject(
        { status: 409 },
      );
      expect(services.media.download).not.toHaveBeenCalled();
    },
  );
  it('copies only the approved file and attaches it through portfolio verification', async () => {
    const { act, tx, services } = fixture('approved');
    const storagePath = 'provider/draft/image.webp';
    tx.optional
      .mockResolvedValueOnce({ id: 'p' })
      .mockResolvedValueOnce({ status: 'approved' })
      .mockResolvedValueOnce({ id: 'draft', photographerId: 'p' } as { id: string })
      .mockResolvedValueOnce({ id: 'p' });
    tx.one
      .mockResolvedValueOnce({ allowed: true })
      .mockResolvedValueOnce({ id: 'draft' })
      .mockResolvedValueOnce({ id: 'copy', storagePath });
    services.media.download.mockResolvedValue(Buffer.from('bytes'));
    services.media.upload.mockResolvedValue({ storagePath });
    services.verify.mockResolvedValue({ width: 100, height: 100 });
    await expect(act('provider', { action: 'copy', portfolioId: 'draft' })).resolves.toEqual({
      status: 'copied',
      portfolioId: 'draft',
      imageId: 'copy',
    });
    expect(services.media.download).toHaveBeenCalledWith('deliveries', 'b/image.jpg');
    expect(services.media.upload).toHaveBeenCalledWith(
      'portfolio-images',
      'provider/draft',
      Buffer.from('bytes'),
      'image/jpeg',
      services.stage,
    );
    expect(services.verify).toHaveBeenCalledWith(storagePath);
  });
  it('requires participation and a personal draft even after consent', async () => {
    await expect(
      fixture('approved', false).act('provider', { action: 'copy', portfolioId: 'draft' }),
    ).rejects.toMatchObject({ status: 403 });
    const { act, tx, services } = fixture('approved');
    tx.one.mockResolvedValueOnce({ allowed: true }).mockRejectedValueOnce(new Error('no draft'));
    await expect(act('provider', { action: 'copy', portfolioId: 'public' })).rejects.toThrow(
      'no draft',
    );
    expect(tx.one).toHaveBeenLastCalledWith(expect.stringContaining("status='draft'"), [
      'public',
      'p',
    ]);
    expect(services.media.download).not.toHaveBeenCalled();
  });
});
