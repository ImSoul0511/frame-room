import { afterEach, expect, it, vi } from 'vitest';
import { listDrivePreviews, downloadDrivePreview, downloadDriveEdit } from './drive-previews';

afterEach(() => vi.unstubAllGlobals());
const folder = 'https://drive.google.com/drive/folders/demo?resourcekey=folder-key';
const photo = {
  id: 'one',
  name: 'Ảnh 01.jpg',
  mimeType: 'image/jpeg' as const,
  resourceKey: 'image-key',
};
it('lists all pages before transferring photos, with the correct link resource keys', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ files: [], nextPageToken: 'next' }))
    .mockResolvedValueOnce(Response.json({ files: [photo] }))
    .mockResolvedValueOnce(new Response('photo'));
  vi.stubGlobal('fetch', fetch);
  const files = await listDrivePreviews(folder, 'fixture');
  expect(files).toEqual([photo]);
  const [url, options] = fetch.mock.calls[1];
  expect(url.searchParams.get('q')).toContain("'demo' in parents");
  expect(url.searchParams.get('pageToken')).toBe('next');
  expect(options.headers.get('X-Goog-Drive-Resource-Keys')).toBe('demo/folder-key');
  const file = await downloadDrivePreview(photo, 'fixture');
  expect(file.name).toBe(photo.name);
  expect(file.type).toBe('image/jpeg');
  expect(fetch.mock.calls[2][0].searchParams.get('alt')).toBe('media');
  expect(fetch.mock.calls[2][1].headers.get('X-Goog-Drive-Resource-Keys')).toBe('one/image-key');
});
it('preserves the link on unavailable folders and rejects oversized downloads up front', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response('', { status: 403 }));
  vi.stubGlobal('fetch', fetch);
  await expect(listDrivePreviews(folder, 'fixture')).rejects.toThrow();
  await expect(downloadDrivePreview({ ...photo, size: '99999999' }, 'fixture')).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(1);
});
it('imports one edited original by Drive file ID and rejects folders', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(photo))
    .mockResolvedValueOnce(new Response('edit'));
  vi.stubGlobal('fetch', fetch);
  await expect(downloadDriveEdit(folder, 'fixture')).rejects.toThrow();
  const file = await downloadDriveEdit('https://drive.google.com/file/d/one/view', 'fixture');
  expect(file.name).toBe(photo.name);
  expect(await file.text()).toBe('edit');
  expect(fetch).toHaveBeenCalledTimes(2);
});
