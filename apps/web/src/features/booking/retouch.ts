import type { Image, Workspace } from '../../lib/types';

export function proofingReviewPhotos(images: Image[], selection?: ReadonlySet<string>) {
  return selection ? images.filter((image) => selection.has(image.id)) : images;
}

export function previousPhotoVersion(images: Image[], photo: Image) {
  if (!photo.originalImageId) return undefined;
  return images
    .filter(
      (candidate) =>
        (candidate.id === photo.originalImageId ||
          candidate.originalImageId === photo.originalImageId) &&
        (candidate.proofRound ?? 1) < (photo.proofRound ?? 1),
    )
    .reduce<Image | undefined>(
      (previous, candidate) =>
        !previous || (candidate.proofRound ?? 1) > (previous.proofRound ?? 1)
          ? candidate
          : previous,
      undefined,
    );
}

export function galleryPreviewPhotos(w: Workspace) {
  const round = w.gallery?.round ?? 1;
  const retouch = retouchPhotos(w);
  if (!retouch) return w.images.filter((image) => (image.proofRound ?? 1) <= round);

  const selected = new Set(w.selections.map(({ imageId }) => imageId));
  return [
    ...retouch,
    ...w.images.filter(
      (image) =>
        !image.originalImageId && !selected.has(image.id) && (image.proofRound ?? 1) <= round,
    ),
  ];
}

export function retouchPhotos(w: Workspace) {
  const { gallery, proofing } = w;
  if (
    !gallery ||
    gallery.skippedRetouch ||
    proofing.mode !== 'select' ||
    !proofing.quota ||
    (gallery.round === 1 && !['selection_submitted', 'finalized'].includes(gallery.status))
  )
    return null;

  const selected = new Set(w.selections.map(({ imageId }) => imageId));
  const originals = w.images.filter((image) => selected.has(image.id));
  const latest = new Map<string, Image>();
  for (const image of w.images) {
    const id = image.originalImageId;
    if (!id || !selected.has(id) || !image.proofRound || image.proofRound > gallery.round) continue;
    if ((latest.get(id)?.proofRound ?? 1) < image.proofRound) latest.set(id, image);
  }
  return originals.map((photo) => {
    const edit = latest.get(photo.id);
    if (!edit) return photo;
    return { ...edit, similarityGroupKey: edit.similarityGroupKey ?? photo.similarityGroupKey };
  });
}
