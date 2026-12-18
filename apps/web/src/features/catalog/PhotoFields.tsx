import { photoCaptionLimit } from '@frameroom/shared';
import { isPhotoCaptionTooLong, photoCaptionLength, photoFieldIssue } from './photo-metadata';
import './photo-metadata.css';
import { Action, Area, Feedback, Select } from '../../components/ui';
import { useApi } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Image, Tag } from '../../lib/types';
import { TagPicker } from './TagPicker';
import { isVisiblePhotoTag } from './photo-tags';

export type PhotoInfo = Pick<Image, 'caption' | 'provenance'> & { tagIds: string[] };

export function PhotoFields({
  value,
  onChange,
  automatic = [],
  error,
}: {
  value: PhotoInfo;
  onChange: (changes: Partial<PhotoInfo>) => void;
  automatic?: string[];
  error?: Error | null;
}) {
  const t = useStrings();
  const tags = useApi<Tag[]>('/v1/tags', true, undefined, 300000);
  const availableTags = tags.data?.filter(
    (tag) => isVisiblePhotoTag(tag) && !automatic.includes(tag.id),
  );
  const count = photoCaptionLength(value.caption);
  const captionIssue = photoFieldIssue(error, 'caption');
  const captionError =
    count > photoCaptionLimit || captionIssue?.reason === 'too_big'
      ? t.portfolio.captionTooLong.replace('{limit}', String(photoCaptionLimit))
      : captionIssue
        ? t.portfolio.captionInvalid
        : undefined;
  return (
    <>
      <Area
        label={t.portfolio.caption}
        value={value.caption}
        onChange={(caption) => onChange({ caption })}
        description={t.portfolio.captionCount
          .replace('{count}', String(count))
          .replace('{limit}', String(photoCaptionLimit))}
        error={captionError}
      />
      <Select
        label={t.portfolio.provenance}
        error={
          photoFieldIssue(error, 'provenance') ? t.portfolio.photoProvenanceInvalid : undefined
        }
        value={value.provenance}
        onChange={(provenance) => onChange({ provenance: provenance as Image['provenance'] })}
      >
        <option value="captured">{t.project.captured}</option>
        <option value="manipulated">{t.project.manipulated}</option>
        <option value="ai_generated">{t.project.aiGenerated}</option>
      </Select>
      <Feedback error={tags.error} />
      {photoFieldIssue(error, 'tagIds') && (
        <p className="notice error" role="alert">
          {t.portfolio.photoTagsInvalid}
        </p>
      )}
      {availableTags?.length ? (
        <details>
          <summary>
            {t.design.allTags} · {value.tagIds.length}/20
          </summary>
          <TagPicker
            tags={availableTags}
            selected={value.tagIds}
            onChange={(tagIds) => onChange({ tagIds })}
          />
        </details>
      ) : null}
    </>
  );
}

type BatchPhoto = PhotoInfo & { attached?: boolean; storagePath?: string };
type SharedField = 'tagIds' | 'caption';

function missing(item: BatchPhoto, key: SharedField) {
  if (item.attached || item.storagePath) return false;
  return key === 'caption' ? !item.caption.trim() : !item.tagIds.length;
}

export function fillMissingPhotoInfo<T extends BatchPhoto>(
  items: T[],
  source: PhotoInfo,
  key: SharedField,
): T[] {
  return items.map((item) => {
    if (!missing(item, key) || (key === 'caption' && isPhotoCaptionTooLong(source.caption)))
      return item;
    return key === 'caption'
      ? { ...item, caption: source.caption.trim() }
      : { ...item, tagIds: [...source.tagIds] };
  });
}

export function CopyPhotoInfo({
  photos,
  source,
  onCopy,
}: {
  photos: BatchPhoto[];
  source: PhotoInfo;
  onCopy: (key: SharedField) => void;
}) {
  const t = useStrings();
  const caption = source.caption.trim();
  const uncaptioned =
    caption && !isPhotoCaptionTooLong(caption)
      ? photos.filter((item) => missing(item, 'caption')).length
      : 0;
  const untagged = source.tagIds.length
    ? photos.filter((item) => missing(item, 'tagIds')).length
    : 0;
  return (
    <>
      {uncaptioned > 0 && (
        <Action secondary onClick={() => onCopy('caption')}>
          {t.site.fillCaption + ' (' + uncaptioned + ')'}
        </Action>
      )}
      {untagged > 0 && (
        <Action secondary onClick={() => onCopy('tagIds')}>
          {t.site.fillTags + ' (' + untagged + ')'}
        </Action>
      )}
    </>
  );
}
