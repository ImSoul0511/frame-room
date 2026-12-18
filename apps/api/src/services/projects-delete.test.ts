import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreativeProject } from '@frameroom/shared';
import type { Transaction } from '../repositories/database.js';
import * as projects from '../repositories/projects.js';
import { deleteProject } from './projects.js';

vi.mock('../repositories/projects.js');
const project = { id: 'project-1', ownerId: 'owner', bookingId: null } as CreativeProject;
const tx = { optional: vi.fn(), execute: vi.fn() } as unknown as Transaction;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(projects.findProject).mockResolvedValue(project);
  vi.mocked(tx.optional).mockResolvedValue(undefined);
  vi.mocked(tx.execute).mockResolvedValue(undefined);
});

describe('deleteProject', () => {
  it('soft-deletes an unbooked project after locking it', async () => {
    await expect(deleteProject(tx, 'owner', 'project-1')).resolves.toEqual({ deleted: true });
    expect(projects.findProject).toHaveBeenCalledWith(tx, 'project-1', true);
    expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining('deleted_at=now()'), [
      'project-1',
    ]);
  });
  it('denies a non-owner', async () => {
    await expect(deleteProject(tx, 'other', 'project-1')).rejects.toMatchObject({ status: 403 });
    expect(tx.execute).not.toHaveBeenCalled();
  });
  it.each(['rejected'] as const)(
    'allows an owner to remove a project with only %s bookings',
    async (status) => {
      vi.mocked(projects.findProject).mockResolvedValueOnce({
        ...project,
        bookingId: 'b',
        bookingStatus: status,
      });
      await deleteProject(tx, 'owner', project.id);
      expect(tx.optional).toHaveBeenCalledWith(
        expect.stringContaining("status not in ('rejected','cancelled')"),
        [project.id],
      );
      expect(tx.execute).toHaveBeenCalledWith(expect.stringContaining('deleted_at=now()'), [
        project.id,
      ]);
    },
  );
  it('dismisses a cancelled project only for its owner', async () => {
    vi.mocked(projects.findProject).mockResolvedValueOnce({
      ...project,
      bookingStatus: 'cancelled',
    });
    await deleteProject(tx, 'owner', project.id);
    expect(tx.execute).toHaveBeenLastCalledWith(
      expect.stringContaining('insert into private.project_archives'),
      ['owner', project.id],
    );
  });
  it.each(['photographer', 'manager'] as const)(
    'only dismisses rejected work for the requesting %s',
    async (bookingRole) => {
      vi.mocked(projects.findProject).mockResolvedValueOnce({
        ...project,
        bookingId: 'b',
        bookingRole,
        bookingStatus: 'rejected',
        projectBookings: [
          {
            id: 'b',
            status: 'rejected',
            providerId: 'p',
            providerType: 'photographer',
            name: 'Mai',
            scheduledStart: '2026-01-02',
            serviceName: 'Portrait',
          },
        ],
      });
      await deleteProject(tx, 'provider', project.id);
      expect(tx.execute).toHaveBeenLastCalledWith(
        expect.stringContaining('insert into private.project_archives'),
        ['provider', project.id],
      );
      expect(tx.execute).not.toHaveBeenCalledWith(
        expect.stringContaining('update creative_projects'),
        expect.anything(),
      );
    },
  );
  it('blocks a provider with a live sibling booking', async () => {
    vi.mocked(projects.findProject).mockResolvedValueOnce({
      ...project,
      bookingId: 'b',
      bookingRole: 'photographer',
      bookingStatus: 'rejected',
      projectBookings: [
        {
          id: 'b2',
          status: 'confirmed',
          providerId: 'p',
          providerType: 'photographer',
          name: 'Mai',
          scheduledStart: '2026-01-02',
          serviceName: 'Portrait',
        },
      ],
    });
    await expect(deleteProject(tx, 'provider', project.id)).rejects.toMatchObject({ status: 409 });
    expect(tx.execute).not.toHaveBeenCalled();
  });
  it('preserves booked projects', async () => {
    vi.mocked(tx.optional).mockResolvedValueOnce({ id: 'booking' });
    await expect(deleteProject(tx, 'owner', 'project-1')).rejects.toMatchObject({
      status: 409,
      reason: 'project_has_booking',
    });
    expect(tx.execute).not.toHaveBeenCalled();
  });
  it('preserves projects while AI work is running', async () => {
    vi.mocked(tx.optional).mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: 'job' });
    await expect(deleteProject(tx, 'owner', 'project-1')).rejects.toMatchObject({
      status: 409,
      reason: 'project_ai_pending',
    });
    expect(tx.execute).not.toHaveBeenCalled();
  });
});
