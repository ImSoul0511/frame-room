import { Action, Area, Feedback, Select } from '../../components/ui';
import { useApi } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Image, Tag } from '../../lib/types';
import { TagPicker } from './TagPicker';

export type PhotoInfo = Pick<Image, 'caption' | 'provenance'> & { tagIds: string[] };

export function PhotoFields({
  value,
  onChange,
  automatic = [],
}: {
  value: PhotoInfo;
  onChange: (changes: Partial<PhotoInfo>) => void;
  automatic?: string[];
}) {
  const t = useStrings();
  const tags = useApi<Tag[]>('/v1/tags', true, undefined, 300000);
  return (
    <>
      <Area
        label={t.portfolio.caption}
        value={value.caption}
        onChange={(caption) => onChange({ caption })}
        error={value.caption.trim().length > 300 ? t.errors.invalid_input : undefined}
      />
      <Select
        label={t.portfolio.provenance}
        value={value.provenance}
        onChange={(provenance) => onChange({ provenance: provenance as Image['provenance'] })}
      >
        <option value="captured">{t.project.captured}</option>
        <option value="manipulated">{t.project.manipulated}</option>
        <option value="ai_generated">{t.project.aiGenerated}</option>
      </Select>
      <Feedback error={tags.error} />
      {tags.data?.length ? (
        <details>
          <summary>
            {t.design.allTags} · {value.tagIds.length}/20
          </summary>
          <TagPicker
            tags={tags.data.filter((tag) => !automatic.includes(tag.id))}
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
    if (!missing(item, key)) return item;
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
    caption && caption.length <= 300 ? photos.filter((item) => missing(item, 'caption')).length : 0;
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
