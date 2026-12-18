import type { Portfolio } from '../../lib/types';
import type { PhotoInfo } from './PhotoFields';
import type { AlbumInfo } from './AlbumFields';
import { RequestError, type RequestErrorDetail } from '../../lib/api';

export type LocalPhoto = PhotoInfo & {
  id: string;
  file: File;
  sortOrder: number;
  storagePath?: string;
  failure?: string;
  failureStatus?: number;
  failureDetails?: readonly RequestErrorDetail[];
};
export type AlbumDraft = {
  owner: string;
  info: AlbumInfo;
  created?: Portfolio;
  photos: LocalPhoto[];
  saved: number;
  submissionId: string;
  approvedPhotos?: { bookingId: string; deliveryId: string; info?: PhotoInfo }[];
  copiedDeliveryIds?: string[];
};
const store = 'drafts';
let database: Promise<IDBDatabase> | undefined;
function open() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('frameroom.portfolio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('blocked'));
  }));
}
export async function readAlbumDraft(key: string) {
  const db = await open();
  return new Promise<AlbumDraft | undefined>((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function saveAlbumDraft(key: string, draft?: AlbumDraft) {
  const db = await open();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    const records = tx.objectStore(store);
    if (draft) records.put(draft, key);
    else records.delete(key);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}
export async function validatePhoto(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new RequestError(400, 'unsupported_image');
  if (file.size > 50 * 1024 * 1024) throw new RequestError(413, 'file_too_large');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new RequestError(400, 'invalid_image'));
      image.src = url;
    });
    if (image.naturalWidth * image.naturalHeight > 40000000)
      throw new RequestError(413, 'file_too_large');
  } finally {
    URL.revokeObjectURL(url);
  }
}
export const mustReplace = (error?: Error) =>
  error instanceof RequestError &&
  [
    'duplicate_portfolio_image',
    'similar_portfolio_image',
    'invalid_image',
    'unsupported_image',
    'file_too_large',
    'image_too_large',
  ].includes(error.reason);
