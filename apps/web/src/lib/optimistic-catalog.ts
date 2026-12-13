import type { CacheUpdate } from './optimistic-cache';
import {
  created,
  entity,
  mapItems,
  mapRecords,
  replaceItem,
  upsert,
  type Mutation,
} from './optimistic-helpers';

export function catalogUpdate(m: Mutation): CacheUpdate | null {
  const { path, method, body } = m;
  const deleting = method === 'DELETE';
  if (/^\/v1\/me(?:\/avatar)?$/.test(path) && method === 'PATCH') {
    const photographerId = entity(m.lookup('/v1/photographers/me')).id;
    return (query, data, result) => {
      if (query === '/v1/me' && data) return { ...entity(data), ...body, ...entity(result) };
      return mapRecords(data, (item) => {
        let next = item;
        if (item.userId === m.userId || (photographerId && item.id === photographerId))
          next = { ...next, ...body };
        if (item.senderId === m.userId)
          next = {
            ...next,
            ...(body.displayName !== undefined ? { senderName: body.displayName } : {}),
            ...(body.avatarPath !== undefined ? { senderAvatarPath: body.avatarPath } : {}),
          };
        if (item.clientId === m.userId && 'clientName' in item)
          next = {
            ...next,
            ...(body.displayName !== undefined ? { clientName: body.displayName } : {}),
            ...(body.avatarPath !== undefined ? { clientAvatarPath: body.avatarPath } : {}),
          };
        if (photographerId && item.photographerId === photographerId && 'providerName' in item)
          next = {
            ...next,
            ...(body.displayName !== undefined ? { providerName: body.displayName } : {}),
            ...(body.avatarPath !== undefined ? { providerAvatarPath: body.avatarPath } : {}),
          };
        return next;
      });
    };
  }

  if (/^\/v1\/photographers\/me(?:\/cover)?$/.test(path))
    return (query, data, result) => {
      if (query === '/v1/photographers/me') return { ...entity(data), ...body, ...entity(result) };
      const detail = entity(data);
      if (
        entity(detail.provider).id &&
        entity(detail.provider).id === entity(m.lookup('/v1/photographers/me')).id
      )
        return { ...detail, ...body, provider: { ...entity(detail.provider), ...body } };
      return data;
    };

  const service = path.match(/^\/v1\/(?:studios\/([^/]+)\/)?services(?:\/([^/]+))?$/);
  if (service) {
    const [, studioId, id] = service;
    return (query, data, result) => {
      const item = created(
        m,
        {
          ownerType: studioId ? 'studio' : 'photographer',
          studioId: studioId ?? null,
          photographerId: null,
          isActive: true,
        },
        result,
      );
      const update = (items: unknown) =>
        id
          ? replaceItem(items, id, { ...body, ...entity(result) }, deleting)
          : upsert(items, item, m.id);
      if (query === '/v1/me/services' || query === `/v1/studios/${studioId}/services`)
        return update(data);
      const detail = entity(data);
      if (Array.isArray(detail.services) && (id || entity(detail.provider).id === studioId)) {
        const services = update(detail.services);
        return services === detail.services ? data : { ...detail, services };
      }
      return data;
    };
  }

  const portfolio = path.match(/^\/v1\/(?:studios\/([^/]+)\/)?portfolios(?:\/([^/]+))?$/);
  if (portfolio) {
    const [, studioId, id] = portfolio;
    return (query, data, result) => {
      const item = created(
        m,
        {
          status: 'draft',
          ownerType: studioId ? 'studio' : 'photographer',
          studioId: studioId ?? null,
          coverUrl: null,
          tags: [],
        },
        result,
      );
      const update = (items: unknown) =>
        id
          ? replaceItem(items, id, { ...body, ...entity(result) }, deleting)
          : upsert(items, item, m.id);
      if (query === '/v1/me/portfolios') return update(data);
      const detail = entity(data);
      if (id && entity(detail.portfolio).id === id)
        return { ...detail, portfolio: { ...entity(detail.portfolio), ...body } };
      if (Array.isArray(detail.portfolios) && (id || entity(detail.provider).id === studioId)) {
        const portfolios = update(detail.portfolios);
        return portfolios === detail.portfolios ? data : { ...detail, portfolios };
      }
      return data;
    };
  }

  const studio = path.match(/^\/v1\/studios(?:\/([^/]+))?$/);
  if (studio)
    return (query, data, result) => {
      const id = studio[1];
      if (query === '/v1/me/studios')
        return id
          ? replaceItem(data, id, { ...body, ...entity(result) }, deleting)
          : upsert(data, created(m, { role: 'manager', district: '' }, result), m.id);
      if (id && query === `/v1/studios/${id}`)
        return {
          ...entity(data),
          ...body,
          provider: { ...entity(entity(data).provider), ...body },
        };
      return data;
    };

  const resource = path.match(/^\/v1\/(?:studios\/([^/]+)\/resources|resources\/([^/]+))$/);
  if (resource)
    return (query, data, result) => {
      if (!/^\/v1\/studios\/[^/]+\/resources$/.test(query)) return data;
      return resource[2]
        ? replaceItem(data, resource[2], { ...body, ...entity(result) }, deleting)
        : query === `/v1/studios/${resource[1]}/resources`
          ? upsert(data, created(m, { isActive: true }, result), m.id)
          : data;
    };

  const member = path.match(/^\/v1\/studios\/([^/]+)\/members\/([^/]+)$/);
  if (member)
    return (query, data) => {
      if (query === `/v1/studios/${member[1]}/team`)
        return mapItems(data, (item) =>
          item.userId === member[2] ? (deleting ? null : { ...item, ...body }) : item,
        );
      if (deleting && member[2] === m.userId && query === '/v1/me/studios')
        return replaceItem(data, member[1], {}, true);
      return data;
    };

  const invitation = path.match(/^\/v1\/invitations\/([^/]+)$/);
  if (invitation)
    return (query, data) =>
      query === '/v1/me/invitations' ? replaceItem(data, invitation[1], body) : data;

  const addon = path.match(/^\/v1\/services\/([^/]+)\/add-ons(?:\/([^/]+))?$/);
  if (addon)
    return (query, data, result) => {
      if (
        query !== `/v1/me/services/${addon[1]}/add-ons` &&
        query !== `/v1/services/${addon[1]}/add-ons`
      )
        return data;
      return addon[2]
        ? replaceItem(data, addon[2], { ...body, ...entity(result) }, deleting)
        : upsert(data, created(m, {}, result), m.id);
    };

  const photo = path.match(/^\/v1\/portfolio-images\/([^/]+)(?:\/tags)?$/);
  if (photo && (method === 'PATCH' || deleting)) {
    const dictionary = m.lookup('/v1/tags');
    const { tagIds, ...details } = body;
    return (_query, data, result) => {
      const value = entity(data);
      if (!Array.isArray(value.images)) return data;
      const images = mapItems(value.images, (item) => {
        if (item.id !== photo[1]) return item;
        if (deleting) return null;
        if (Array.isArray(result)) return { ...item, ...details, tags: result };
        if (!Array.isArray(tagIds) || !Array.isArray(dictionary)) return { ...item, ...details };
        const automatic = Array.isArray(item.tags)
          ? item.tags.filter((tag) => tag.assignmentSource && tag.assignmentSource !== 'manual')
          : [];
        return {
          ...item,
          ...details,
          tags: [...automatic, ...dictionary.filter((tag) => tagIds.includes(tag.id))],
        };
      });
      return images === value.images ? data : { ...value, images };
    };
  }

  const availability = path.match(/^\/v1\/(?:photographers|studios)\/[^/]+\/availability-setting$/);
  if (availability) return (query, data) => (query === path ? { ...entity(data), ...body } : data);
  return null;
}
