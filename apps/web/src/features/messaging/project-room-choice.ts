import type { Conversation } from './types';

export function needsProjectRoomChoice(
  entries: Conversation[],
  project: string | null,
  booking: string | null,
) {
  return Boolean(
    project &&
    !booking &&
    entries.filter((item) => item.bookingId && item.projectId === project).length > 1,
  );
}
