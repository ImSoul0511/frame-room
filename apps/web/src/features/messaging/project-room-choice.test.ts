import { expect, it } from 'vitest';
import type { Conversation } from './types';
import { needsProjectRoomChoice } from './project-room-choice';

it('prompts for a room only when multiple project bookings are available without a selected booking', () => {
  const entries = [
    { projectId: 'p', bookingId: 'one' },
    { projectId: 'p', bookingId: 'two' },
    { projectId: 'other', bookingId: 'three' },
  ] as Conversation[];
  expect(needsProjectRoomChoice(entries, 'p', null)).toBe(true);
  expect(needsProjectRoomChoice(entries, 'p', 'one')).toBe(false);
  expect(needsProjectRoomChoice(entries, 'other', null)).toBe(false);
});
