import type { Image, Workspace } from '../../lib/types';

export function retouchPhotos(w: Workspace) {
  const { gallery, proofing } = w;
  if (
    !gallery ||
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
