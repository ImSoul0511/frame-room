import type { CacheUpdate } from './optimistic-cache';
import { created, entity, replaceItem, upsert, type Mutation } from './optimistic-helpers';

export function adminUpdate(m: Mutation): CacheUpdate | null {
  const { path, body } = m;
  const notification = path.match(/^\/v1\/me\/notifications\/([^/]+)$/);
  if (notification)
    return (query, data, result) =>
      query === '/v1/me/notifications' || query === '/v1/me/notifications/pages'
        ? replaceItem(data, notification[1], { readAt: m.now, ...entity(result) })
        : data;
  if (path === '/v1/reports')
    return (query, data, result) =>
      query === '/v1/admin/reports'
        ? upsert(data, created(m, { status: 'open', outcome: null }, result), m.id)
        : data;
  const report = path.match(/^\/v1\/admin\/reports\/([^/]+)(?:\/decisions)?$/);
  if (report)
    return (query, data, result) => {
      const changes =
        m.method === 'PATCH'
          ? body
          : {
              status: body.decision === 'deferred' ? 'open' : 'resolved',
              awaitingVerification: body.decision === 'deferred',
              outcome: body.decision === 'deferred' ? null : body.decision,
            };
      if (query === '/v1/admin/reports')
        return replaceItem(data, report[1], { ...changes, ...entity(result) });
      if (query === `/v1/admin/reports/${report[1]}`)
        return {
          ...entity(data),
          report: { ...entity(entity(data).report), ...changes },
        };
      return data;
    };
  const review = path.match(/^\/v1\/admin\/review-reassessments\/([^/]+)\/decisions$/);
  if (review)
    return (query, data) =>
      query === '/v1/admin/review-reassessments' ? replaceItem(data, review[1], {}, true) : data;
  if (path === '/v1/admin/moderation')
    return (_query, data) => {
      const value = entity(data);
      if (body.targetType === 'portfolio' && entity(value.portfolio).id === body.targetId)
        return {
          ...value,
          portfolio: { ...entity(value.portfolio), status: body.isHidden ? 'hidden' : 'published' },
        };
      return data;
    };
  return null;
}
