export type Entity = Record<string, unknown>;
export type Mutation = {
  path: string;
  method: string;
  body: Entity;
  userId: string;
  id: string;
  now: string;
  lookup: (path: string) => unknown;
};
export const entity = (value: unknown): Entity =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Entity) : {};

export function mapRecords(data: unknown, update: (item: Entity) => Entity): unknown {
  if (Array.isArray(data)) {
    const values = data.map((item: unknown) => mapRecords(item, update));
    return values.some((item, index) => item !== data[index]) ? values : data;
  }
  if (!data || typeof data !== 'object') return data;
  let value = entity(data);
  for (const [key, original] of Object.entries(value)) {
    const next = mapRecords(original, update);
    if (next !== original) value = { ...value, [key]: next };
  }
  return update(value);
}

export function mapItems(data: unknown, update: (item: Entity) => Entity | null): unknown {
  if (Array.isArray(data)) {
    let changed = false;
    const items = data.flatMap((item: unknown) => {
      const next = update(entity(item));
      if (next !== item) changed = true;
      return next === null ? [] : [next];
    });
    return changed ? items : data;
  }
  const value = entity(data);
  if (Array.isArray(value.items)) {
    const items = mapItems(value.items, update);
    return items === value.items ? data : { ...value, items };
  }
  return data;
}

export function upsert(data: unknown, item: Entity, temporaryId: string): unknown {
  if (!Array.isArray(data)) return data;
  const found = data.some((value: Entity) => value.id === item.id || value.id === temporaryId);
  if (found)
    return mapItems(data, (value) =>
      value.id === item.id || value.id === temporaryId ? { ...value, ...item } : value,
    );
  return [item, ...data];
}

export const replaceItem = (data: unknown, id: string, changes: Entity, remove = false) =>
  mapItems(data, (item) => (item.id === id ? (remove ? null : { ...item, ...changes }) : item));

export const created = (mutation: Mutation, defaults: Entity, result?: unknown): Entity => ({
  id: mutation.id,
  createdAt: mutation.now,
  updatedAt: mutation.now,
  ...defaults,
  ...mutation.body,
  ...entity(result),
});
