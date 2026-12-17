import { it, expect } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { watchStudioAccess } from './studio-access';

it.each(['photographer', null])('drops privileged data when manager becomes %s', (role) => {
  const client = new QueryClient();
  const stop = watchStudioAccess(client);
  const key = ['api', 'user', '/v1/me/studios'];
  const bookings = ['api', 'user', '/v1/bookings?studioId=old'];
  const project = ['api', 'user', '/v1/creative-projects/123?studioId=old'];
  const calendar = ['api', 'user', '/v1/studios/old/schedule?from=today'];
  const chat = ['conversation', 'user', 'room', 'booking'];
  const draft = ['message-draft', 'user', 'draft'];
  const other = ['api', 'another', bookings[2]];
  client.setQueryData(key, [{ id: 'old', role: 'manager' }]);
  for (const path of [bookings, project, calendar, chat, draft, other])
    client.setQueryData(path, 'private');
  client.setQueryData(key, [{ id: 'old', name: 'renamed', role: 'manager' }]);
  expect(client.getQueryData(bookings)).toBe('private');
  const next = role ? [{ id: 'old', role }] : [];
  client.setQueryData(key, next);
  for (const path of [bookings, project, calendar, chat])
    expect(client.getQueryData(path)).toBeUndefined();
  expect(client.getQueryData(key)).toEqual(next);
  expect(client.getQueryData(draft)).toBe('private');
  expect(client.getQueryData(other)).toBe('private');
  stop();
  client.clear();
});
