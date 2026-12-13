export function authorPhotos(
  type: 'studio' | 'photographer',
  id: string,
  project: string | null,
  filter: { genre?: string; tag?: string },
) {
  const params = new URLSearchParams({ [type + 'Id']: id });
  if (project) params.set('project', project);
  if (filter.tag) params.set('tags', filter.tag);
  const path = filter.genre ? '/genres/' + encodeURIComponent(filter.genre) : '/inspiration';
  return path + '?' + params;
}
