import type { CreativeProject } from '@frameroom/shared';
import type { Translations } from '../../lib/i18n';

export function belongsToStudio(project: CreativeProject, studioId: string) {
  if (project.studioId) return project.studioId === studioId;
  return Boolean(
    project.bookingId &&
    project.serviceStudioId === studioId &&
    (project.bookingRole === 'manager' || project.bookingRole === 'photographer'),
  );
}

export function projectRole(t: Translations, p: CreativeProject, userId?: string) {
  switch (p.bookingRole) {
    case 'client':
      return t.client;
    case 'manager':
      return t.workspaceUi.studioManager;
    case 'photographer':
      return t.photographer;
  }
  if (p.ownerId && p.ownerId === userId) return p.bookingId ? t.client : t.project.owner;
  if (p.studioId && p.canManageProject) return t.workspaceUi.studioManager;
  return t.project.member;
}

export function needsAction(p: CreativeProject, now: number) {
  if (!p.bookingRole) return false;
  const client = p.bookingRole === 'client';
  switch (p.bookingStatus) {
    case 'completed':
      return Boolean(p.sampleAction);
    case 'pending':
      return !client && Date.parse(p.scheduledStart ?? '') > now;
    case 'in_progress':
      return !client;
    case 'delivered':
      return client;
    case 'proofing':
      if (!p.proofingStage) return false;
      return (
        client ===
        [
          'selectingPhotos',
          'reviewingPhotos',
          'awaitingSelectionApproval',
          'awaitingProofApproval',
          'awaitingLayoutRequest',
        ].includes(p.proofingStage)
      );
    default:
      return false;
  }
}

export function sortProjects(
  projects: CreativeProject[],
  order: string,
  language: string,
  now: number,
) {
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
  const upcoming = (p: CreativeProject) => {
    const time = Date.parse(p.scheduledStart ?? '');
    return time >= now && ['pending', 'confirmed'].includes(p.bookingStatus ?? '')
      ? time
      : Infinity;
  };
  return [...projects].sort((a, b) => {
    if (order === 'name') return collator.compare(a.title, b.title);
    const diff =
      order === 'action'
        ? Number(needsAction(b, now)) - Number(needsAction(a, now))
        : order === 'shoot'
          ? upcoming(a) - upcoming(b)
          : 0;
    return diff || Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
}
