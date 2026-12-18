import { expect, it } from 'vitest';
import { mergeMessage } from './message-history';
import type { Message } from './types';
it('deduplicates a realtime echo, keeping cursor and ordering across a late mutation', () => {
  const item = {
    id: '2',
    senderId: 'a',
    submissionId: 'k',
    createdAt: '2026-11-12T00:00:00Z',
  } as Message;
  const history = { pageParams: [''], pages: [{ items: [item], before: 'cursor' }] };
  expect(mergeMessage(history, item)).toBe(history);
  expect(mergeMessage(history, { ...item, id: '3' })).toBe(history);
  const result = mergeMessage(history, {
    ...item,
    id: '1',
    senderId: 'b',
    createdAt: '2026-11-11T00:00:00Z',
  });
  expect(result?.pages[0].items.map((m) => m.id)).toEqual(['2', '1']);
  expect(result?.pages[0].before).toBe('cursor');
});
