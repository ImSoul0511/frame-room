import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreativeProject } from '@frameroom/shared';
import type { Transaction } from '../repositories/database.js';
import { findProject } from '../repositories/projects.js';
import { addProjectMember, listProjectMembers, removeProjectMember } from './project-members.js';

vi.mock('../repositories/projects.js');
const project = { id: 'project', ownerId: 'owner' } as CreativeProject;
const member = { userId: 'member', userName: 'linh', displayName: 'Linh' };
const tx = {
  rows: vi.fn(),
  optional: vi.fn(),
  execute: vi.fn(),
} as unknown as Transaction;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(findProject).mockResolvedValue(project);
  vi.mocked(tx.optional).mockResolvedValue(member);
  vi.mocked(tx.execute).mockResolvedValue(undefined);
});

describe('project member access', () => {
  it('checks project access before exposing the member list', async () => {
    vi.mocked(findProject).mockRejectedValue({ status: 404 });
    await expect(listProjectMembers(tx, 'project')).rejects.toMatchObject({ status: 404 });
    expect(tx.rows).not.toHaveBeenCalled();
  });

  it.each(['member', 'provider', 'outsider'])('denies member changes by a %s', async (actor) => {
    await expect(
      addProjectMember(tx, actor, 'project', { userName: 'linh' }),
    ).rejects.toMatchObject({
      status: 403,
      reason: 'project_owner_required',
    });
    await expect(removeProjectMember(tx, actor, 'project', 'member')).rejects.toMatchObject({
      status: 403,
    });
    expect(tx.optional).not.toHaveBeenCalled();
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('creates a pending invitation without granting membership', async () => {
    await expect(addProjectMember(tx, 'owner', 'project', { userName: 'linh' })).resolves.toEqual({
      ...member,
      role: 'pending',
    });
    expect(findProject).toHaveBeenCalledWith(tx, 'project', true);
    expect(tx.optional).toHaveBeenLastCalledWith(
      expect.stringContaining('insert into private.project_invitations'),
      ['project', 'member', 'owner'],
    );
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('rejects missing accounts without changing membership', async () => {
    vi.mocked(tx.optional).mockResolvedValue(undefined);
    await expect(
      addProjectMember(tx, 'owner', 'project', { userName: 'missing' }),
    ).rejects.toMatchObject({
      status: 404,
      reason: 'project_member_not_found',
    });
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('protects the owner from membership addition and removal', async () => {
    vi.mocked(tx.optional).mockResolvedValue({ ...member, userId: 'owner' });
    await expect(
      addProjectMember(tx, 'owner', 'project', { userName: 'linh' }),
    ).rejects.toMatchObject({
      status: 409,
      reason: 'project_owner_protected',
    });
    await expect(removeProjectMember(tx, 'owner', 'project', 'owner')).rejects.toMatchObject({
      status: 409,
      reason: 'project_owner_protected',
    });
    expect(tx.execute).not.toHaveBeenCalled();
  });

  it('scopes removal to the current project', async () => {
    await expect(removeProjectMember(tx, 'owner', 'project', 'member')).resolves.toEqual({
      deleted: true,
    });
    expect(findProject).toHaveBeenCalledWith(tx, 'project', true);
    expect(tx.execute).toHaveBeenCalledWith(
      'delete from project_members where project_id=$1 and user_id=$2',
      ['project', 'member'],
    );
  });
});
