import { expect, it } from 'vitest';
import type { Image, Workspace } from '../../lib/types';
import {
  galleryPreviewPhotos,
  previousPhotoVersion,
  proofingReviewPhotos,
  retouchPhotos,
} from './retouch';

it('browses old previews alongside revised photos when reviewing a published retouch round', () => {
  const workspace = {
    gallery: { round: 2, status: 'open_for_selection' },
    proofing: { mode: 'select', quota: 1 },
    selections: [{ imageId: 'selected' }],
    images: [
      { id: 'selected', proofRound: 1 },
      { id: 'old-unselected', proofRound: 1 },
      { id: 'retouched', proofRound: 2, originalImageId: 'selected' },
    ],
  } as Workspace;
  const previews = galleryPreviewPhotos(workspace);
  expect(proofingReviewPhotos(previews).map((image) => image.id)).toEqual([
    'retouched',
    'old-unselected',
  ]);
  expect(proofingReviewPhotos(previews, new Set(['retouched'])).map((image) => image.id)).toEqual([
    'retouched',
  ]);
});

it('finds the immediate previous version in the same photo history', () => {
  const images = [
    { id: 'original', proofRound: 1 },
    { id: 'v2', originalImageId: 'original', proofRound: 2 },
    { id: 'v4', originalImageId: 'original', proofRound: 4 },
    { id: 'other-v3', originalImageId: 'another-photo', proofRound: 3 },
  ] as Image[];
  expect(previousPhotoVersion(images, images[2])?.id).toBe('v2');
  expect(previousPhotoVersion(images, images[1])?.id).toBe('original');
  expect(previousPhotoVersion(images, images[0])).toBeUndefined();
});

it('keeps unselected previews visible without adding them to the retouch selection', () => {
  const workspace = {
    gallery: { round: 3, status: 'draft' },
    proofing: { mode: 'select', quota: 2 },
    selections: [{ imageId: 'selected' }, { imageId: 'awaiting-edit' }],
    images: [
      { id: 'selected', proofRound: 1 },
      { id: 'awaiting-edit', proofRound: 1 },
      { id: 'unselected', proofRound: 1 },
      { id: 'edit-v2', proofRound: 2, originalImageId: 'selected' },
      { id: 'edit-v3', proofRound: 3, originalImageId: 'selected' },
      { id: 'drive-edit', proofRound: 2 },
      { id: 'future', proofRound: 4 },
    ],
  } as Workspace;

  expect(galleryPreviewPhotos(workspace).map((image) => image.id)).toEqual([
    'edit-v3',
    'awaiting-edit',
    'unselected',
    'drive-edit',
  ]);
  expect(retouchPhotos(workspace)?.map((image) => image.id)).toEqual(['edit-v3', 'awaiting-edit']);
});
