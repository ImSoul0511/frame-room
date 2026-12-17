import { lookupEmailSchema } from '@frameroom/shared';

export function providerTerm(value: string) {
  return value.trim().replace(/^@/, '').trim();
}

export function targetsProvider(value: string) {
  return /^@\s*[a-z0-9_]+$/i.test(value.trim()) || lookupEmailSchema.safeParse(value).success;
}

export function clearPhotoFilters(params: URLSearchParams) {
  for (const key of ['mode', 'tag', 'tags', 'sort']) params.delete(key);
}
