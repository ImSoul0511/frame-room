import type { Tag } from '../../lib/types';

export function isVisiblePhotoTag(tag: Tag) {
  const isSource = (tag.category || tag.kind) === 'source';
  return !(
    isSource &&
    [tag.slug, tag.name, tag.nameVi].some(
      (value) => value && /^(?:source[-_: ]+)?bonaparte$/i.test(value.trim()),
    )
  );
}
