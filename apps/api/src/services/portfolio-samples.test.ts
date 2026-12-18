import { describe, it, expect, vi } from 'vitest';
import type { Transaction } from '../repositories/database.js';
import {
  changeSample,
  listSampleBookings,
  portfolioSamples,
  portfolioSampleSources,
} from './portfolio-samples.js';
import type { Booking } from '@frameroom/shared';

function fixture(last?: string, attended = true, studioId?: string) {
  const tx = {
    one: vi
      .fn()
      .mockResolvedValueOnce({ allowed: true })
      .mockResolvedValueOnce({
        id: 'b',
        clientId: 'client',
        status: 'completed',
        photographerId: 'p',
        studioId,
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
  it('records a studio request separately from the photographer permission', async () => {
    const { act, tx } = fixture(undefined, true, 'studio');
    await expect(act('manager', { action: 'request', studioId: 'studio' })).resolves.toEqual({
      status: 'pending',
    });
    expect(tx.optional).toHaveBeenCalledWith(expect.stringContaining("details->>'studioId'"), [
      'b',
      'image',
      'studio',
      true,
    ]);
    const event = tx.execute.mock.calls.find(([sql]) => sql.includes('booking_events'));
    expect(JSON.parse(event![1][3])).toEqual({
      deliveryId: 'image',
      studioId: 'studio',
      status: 'pending',
    });
  });
  it('rejects another studio and non-managers before copying', async () => {
    await expect(
      fixture('approved', true, 'studio').act('manager', { action: 'copy', studioId: 'other' }),
    ).rejects.toMatchObject({ status: 403 });
    const { act, tx, services } = fixture('approved', true, 'studio');
    tx.one.mockResolvedValue({ allowed: false });
    await expect(act('member', { action: 'copy', studioId: 'studio' })).rejects.toMatchObject({
      status: 403,
    });
    expect(services.media.download).not.toHaveBeenCalled();
  });
  it('lets only the client approve the studio request', async () => {
    await expect(
      fixture('pending', true, 'studio').act('client', { action: 'approve', studioId: 'studio' }),
    ).resolves.toEqual({ status: 'approved' });
    await expect(
      fixture('pending', true, 'studio').act('manager', { action: 'approve', studioId: 'studio' }),
    ).rejects.toMatchObject({ status: 403 });
  });
  it.each(['approved', 'copied'])(
    'copies studio photos into another studio draft after %s',
    async (status) => {
      const { act, tx, services } = fixture(status, true, 'studio');
      tx.optional.mockReset();
      tx.optional
        .mockResolvedValueOnce({ status })
        .mockResolvedValueOnce({ id: 'draft', studioId: 'studio', ownerType: 'studio' });
      tx.one
        .mockResolvedValueOnce({ allowed: true })
        .mockResolvedValueOnce({ allowed: true })
        .mockResolvedValueOnce({ id: 'draft' })
        .mockResolvedValueOnce({ allowed: true })
        .mockResolvedValueOnce({ id: 'copy' });
      services.media.download.mockResolvedValue(Buffer.from('bytes'));
      services.media.upload.mockResolvedValue({ storagePath: 'manager/draft/image.webp' });
      services.verify.mockResolvedValue({ width: 100, height: 100 });
      await expect(
        act('manager', {
          action: 'copy',
          studioId: 'studio',
          portfolioId: 'draft',
          photo: { caption: 'Studio caption', provenance: 'manipulated', tagIds: [] },
        }),
      ).resolves.toMatchObject({ status: 'copied', portfolioId: 'draft' });
      expect(tx.one).toHaveBeenCalledWith(
        expect.stringContaining("studio_id=$2 and status in ('draft','published')"),
        ['draft', 'studio'],
      );
      const insert = tx.one.mock.calls.find(([sql]) =>
        sql.includes('insert into portfolio_images'),
      );
      expect(insert?.[1]?.[4]).toBe('Studio caption');
      expect(insert?.[1]?.[6]).toBe('manipulated');
    },
  );
  it('does not duplicate a client photo already in the target album', async () => {
    const { act, tx, services } = fixture('copied', true, 'studio');
    tx.one
      .mockResolvedValueOnce({ allowed: true })
      .mockResolvedValueOnce({ allowed: true })
      .mockResolvedValueOnce({ id: 'draft' });
    tx.rows.mockResolvedValueOnce([{ imageId: 'existing' }]);
    await expect(
      act('manager', { action: 'copy', studioId: 'studio', portfolioId: 'draft' }),
    ).resolves.toEqual({ status: 'copied', portfolioId: 'draft', imageId: 'existing' });
    expect(services.media.download).not.toHaveBeenCalled();
    expect(tx.execute).not.toHaveBeenCalled();
  });
  it('restores the source selection only for an album owner and existing images', async () => {
    const tx = {
      optional: vi.fn().mockResolvedValue({ studioId: 'studio' }),
      rows: vi
        .fn()
        .mockResolvedValue([{ bookingId: 'b', deliveryId: 'image', imageId: 'existing' }]),
    };
    await expect(
      portfolioSampleSources(tx as unknown as Transaction, 'manager', 'draft'),
    ).resolves.toEqual([{ bookingId: 'b', deliveryId: 'image', imageId: 'existing' }]);
    expect(tx.rows).toHaveBeenCalledWith(
      expect.stringContaining('from portfolio_images i join private.booking_events e'),
      ['draft'],
    );
    tx.optional.mockResolvedValue(undefined);
    tx.rows.mockClear();
    await expect(
      portfolioSampleSources(tx as unknown as Transaction, 'outsider', 'draft'),
    ).rejects.toMatchObject({ status: 404 });
    expect(tx.rows).not.toHaveBeenCalled();
  });
  it('scopes history and photo counts to participating photographers and eligible files', async () => {
    const { tx } = fixture();
    await listSampleBookings(tx as unknown as Transaction, 'provider');
    const [sql, args] = tx.rows.mock.calls[0];
    expect(args).toEqual(['provider', null]);
    for (const condition of [
      "b.status='completed'",
      'private.can_read_booking(b.id)',
      'private.provider_side(b.id)',
      'booking_attendance',
      "e.details->>'photographerId'",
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
  it.each([undefined, 'pending', 'declined'])(
    'blocks copying when the decision is %s',
    async (status) => {
      const { act, services } = fixture(status);
      await expect(act('provider', { action: 'copy', portfolioId: 'draft' })).rejects.toMatchObject(
        { status: 409 },
      );
      expect(services.media.download).not.toHaveBeenCalled();
    },
  );
  it.each(['approved', 'copied'])(
    'copies a personal photo into another draft after %s',
    async (status) => {
      const { act, tx, services } = fixture(status);
      const storagePath = 'provider/draft/image.webp';
      tx.optional
        .mockResolvedValueOnce({ id: 'p' })
        .mockResolvedValueOnce({ status })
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
    },
  );
  it('requires participation and a personal draft even after consent', async () => {
    await expect(
      fixture('approved', false).act('provider', { action: 'copy', portfolioId: 'draft' }),
    ).rejects.toMatchObject({ status: 403 });
    const { act, tx, services } = fixture('approved');
    tx.one.mockResolvedValueOnce({ allowed: true }).mockRejectedValueOnce(new Error('no draft'));
    await expect(act('provider', { action: 'copy', portfolioId: 'public' })).rejects.toThrow(
      'no draft',
    );
    expect(tx.one).toHaveBeenLastCalledWith(
      expect.stringContaining("status in ('draft','published')"),
      ['public', 'p'],
    );
    expect(services.media.download).not.toHaveBeenCalled();
  });
});
