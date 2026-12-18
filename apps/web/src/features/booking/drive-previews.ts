import {
  driveFolderId,
  driveShareUrlSchema,
  galleryDriveUrlSchema,
  uploadInputLimit,
} from '@frameroom/shared';
import { z } from 'zod';

const formats = ['image/jpeg', 'image/png', 'image/webp'] as const;
const pageSchema = z.object({
  nextPageToken: z.string().optional(),
  incompleteSearch: z.boolean().optional(),
  files: z.array(
    z.object({
      id: z.string().regex(/^[\w-]+$/),
      name: z.string(),
      resourceKey: z.string().optional(),
      size: z.string().optional(),
      mimeType: z.enum(formats),
    }),
  ),
});
type DriveFile = z.infer<typeof pageSchema>['files'][number];
const endpoint = 'https://www.googleapis.com/drive/v3/files';

async function driveRequest(
  url: URL,
  key: string,
  id: string,
  resourceKey?: string | null,
  signal?: AbortSignal,
) {
  url.searchParams.set('supportsAllDrives', 'true');
  url.searchParams.set('key', key);
  const headers = new Headers();
  if (resourceKey && /^[\w-]+$/.test(resourceKey))
    headers.set('X-Goog-Drive-Resource-Keys', id + '/' + resourceKey);
  const response = await fetch(url, {
    headers,
    credentials: 'omit',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(90000)])
      : AbortSignal.timeout(90000),
  });
  if (!response.ok) throw new Error('Drive request failed');
  return response;
}

export async function listDrivePreviews(link: string, key: string) {
  const folder = driveFolderId(galleryDriveUrlSchema.parse(link));
  const resourceKey = new URL(link).searchParams.get('resourcekey');
  const url = new URL(endpoint);
  const images = formats.map((type) => "mimeType = '" + type + "'").join(' or ');
  url.searchParams.set('q', "'" + folder + "' in parents and trashed = false and (" + images + ')');
  url.searchParams.set(
    'fields',
    'nextPageToken,incompleteSearch,files(id,name,mimeType,size,resourceKey)',
  );
  url.searchParams.set('pageSize', '1000');
  url.searchParams.set('orderBy', 'name_natural');
  url.searchParams.set('includeItemsFromAllDrives', 'true');
  const photos: DriveFile[] = [];
  for (;;) {
    const response = await driveRequest(url, key, folder, resourceKey);
    const page = pageSchema.parse(await response.json());
    if (page.incompleteSearch) throw new Error('Incomplete Drive listing');
    photos.push(...page.files);
    if (!page.nextPageToken) return photos;
    url.searchParams.set('pageToken', page.nextPageToken);
  }
}

export async function downloadDrivePreview(photo: DriveFile, key: string, signal?: AbortSignal) {
  const limit = uploadInputLimit('gallery-previews');
  if (Number(photo.size) > limit) throw new Error('Drive file too large');
  const url = new URL(endpoint + '/' + photo.id);
  url.searchParams.set('alt', 'media');
  const response = await driveRequest(url, key, photo.id, photo.resourceKey, signal);
  if (Number(response.headers.get('content-length')) > limit)
    throw new Error('Drive file too large');
  const blob = await response.blob();
  if (blob.size > limit || !blob.size) throw new Error('Invalid Drive file');
  return new File([blob], photo.name, { type: photo.mimeType });
}
export async function downloadDriveEdit(link: string, key: string, signal?: AbortSignal) {
  const source = new URL(driveShareUrlSchema.parse(link));
  if (!source.pathname.startsWith('/file/')) throw new Error('Expected a single Drive file');
  const id = driveFolderId(source.href);
  const resourceKey = source.searchParams.get('resourcekey');
  const url = new URL(endpoint + '/' + id);
  url.searchParams.set('fields', 'id,name,mimeType,size,resourceKey');
  const response = await driveRequest(url, key, id, resourceKey, signal);
  const photo = pageSchema.shape.files.element.parse(await response.json());
  if (photo.id !== id) throw new Error('Unexpected Drive file');
  return downloadDrivePreview(
    { ...photo, resourceKey: photo.resourceKey ?? resourceKey ?? undefined },
    key,
    signal,
  );
}
