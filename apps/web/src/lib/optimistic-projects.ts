import type { CacheUpdate } from './optimistic-cache';
import { created, entity, replaceItem, upsert, type Mutation } from './optimistic-helpers';

export function projectUpdate(m: Mutation): CacheUpdate | null {
  const project = m.path.match(/^\/v1\/creative-projects(?:\/([^/]+))?$/);
  if (project)
    return (query, data, result) => {
      const id = project[1];
      const list = query.split('?')[0] === '/v1/creative-projects';
      const current =
        query === '/v1/creative-projects' ||
        (m.body.studioId && query === `/v1/creative-projects?studioId=${m.body.studioId}`);
      if (!id && current)
        return upsert(
          data,
          created(
            m,
            {
              ownerId: m.body.studioId ? null : m.userId,
              bookingId: null,
              brief: null,
              selectedArtifactIds: [],
              referencePaths: [],
              version: 1,
            },
            result,
          ),
          m.id,
        );
      const changes = { ...m.body, ...entity(result) };
      if (list && id) return replaceItem(data, id, changes, m.method === 'DELETE');
      if (query === `/v1/creative-projects/${id}` && m.method !== 'DELETE')
        return { ...entity(data), ...changes };
      if (entity(entity(data).project).id === id && id && m.method !== 'DELETE')
        return { ...entity(data), project: { ...entity(entity(data).project), ...changes } };
      return data;
    };
  const job = m.path.match(/^\/v1\/creative-projects\/([^/]+)\/ai-jobs$/);
  if (job)
    return (query, data, result) =>
      query === m.path
        ? upsert(
            data,
            created(
              m,
              {
                projectId: job[1],
                status: 'queued',
                result: null,
                error: null,
              },
              result,
            ),
            m.id,
          )
        : data;
  const quote = m.path.match(/^\/v1\/conversations\/([^/]+)\/quotes$/);
  if (quote) {
    const previous = m.lookup(m.path) as { version: number }[] | undefined;
    const version = (previous?.[0]?.version ?? 0) + 1;
    return (query, data, result) =>
      query === m.path
        ? upsert(
            data,
            created({ ...m, body: {} }, { terms: m.body, version, bookingId: null }, result),
            m.id,
          )
        : data;
  }
  const action = m.path.match(/^\/v1\/ai-actions\/([^/]+)\/(confirm|reject)$/);
  if (action)
    return (query, data, result) =>
      /\/actions$/.test(query)
        ? replaceItem(data, action[1], {
            // Applying an AI action can change several server resources. Keep it
            // proposed until the server actually accepts the confirmation.
            ...(action[2] === 'reject' ? { status: 'rejected' } : {}),
            ...entity(result),
          })
        : data;
  return null;
}
