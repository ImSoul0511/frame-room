import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useStrings } from '../../lib/i18n';
import type { Tag } from '../../lib/types';

export interface DiscoveryPhoto {
  id: string;
  portfolioId: string;
  caption: string;
  url: string;
  thumbnailUrl?: string;
  width?: number | null;
  height?: number | null;
  ownerName?: string | null;
  tags: Tag[];
}

type GridPhoto = Omit<DiscoveryPhoto, 'tags'>;

function PhotoGridImage({
  photo,
  label,
  width,
}: {
  photo: GridPhoto;
  label: string;
  width: number;
}) {
  const t = useStrings();
  const [failedSource, setFailedSource] = useState<string>();
  const thumb = photo.thumbnailUrl;
  const source = failedSource === photo.url ? thumb : photo.url;
  // Thumbnails fit inside a 320px square. Portraits have fewer than 320 horizontal pixels.
  const thumbWidth =
    photo.width && photo.height
      ? Math.max(1, Math.round((320 * photo.width) / Math.max(photo.width, photo.height)))
      : 0;
  const responsive =
    thumb && photo.url && !failedSource && thumbWidth && photo.width && photo.width > thumbWidth;
  if (!width) return null;
  return source && source !== failedSource && failedSource !== 'unavailable' ? (
    <img
      src={source}
      srcSet={responsive ? `${thumb} ${thumbWidth}w, ${photo.url} ${photo.width}w` : undefined}
      sizes={responsive ? `${Math.ceil(width)}px` : undefined}
      alt={label}
      loading="lazy"
      decoding="async"
      width={photo.width || undefined}
      height={photo.height || undefined}
      onError={(event) => {
        const current = event.currentTarget.currentSrc;
        const failedThumb = thumb && current === new URL(thumb, document.baseURI).href;
        setFailedSource(failedSource ? 'unavailable' : failedThumb ? thumb : photo.url);
      }}
    />
  ) : (
    <span className="image-unavailable">{t.discovery.noImage}</span>
  );
}

export function PhotoDiscoveryGrid({
  photos,
  className,
  onOpenPhoto,
}: {
  photos: GridPhoto[];
  className?: string;
  onOpenPhoto?: (index: number) => void;
}) {
  const t = useStrings();
  const [params] = useSearchParams();
  const project = params.get('project');
  const grid = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ width: 0, columns: 4, gap: 20 });
  useLayoutEffect(() => {
    const element = grid.current;
    if (!element) return;
    const measure = () => {
      const styles = getComputedStyle(element);
      const next = {
        width: element.clientWidth,
        columns: Number(styles.getPropertyValue('--photo-columns')) || 4,
        gap: parseFloat(styles.columnGap) || 20,
      };
      setLayout((previous) =>
        previous.width === next.width &&
        previous.columns === next.columns &&
        previous.gap === next.gap
          ? previous
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const columnWidth = Math.max(
    0,
    (layout.width - (layout.columns - 1) * layout.gap) / layout.columns,
  );
  const bottoms = Array<number>(layout.columns).fill(0);
  // Placement depends only on metadata and earlier photos, never image load order.
  // Appending a page therefore leaves every existing photo in the same position.
  const positions = photos.map((photo) => {
    const column = bottoms.indexOf(Math.min(...bottoms));
    const ratio =
      photo.width && photo.width > 0 && photo.height && photo.height > 0
        ? photo.width / photo.height
        : 3 / 4;
    const height = columnWidth / ratio;
    const position = {
      top: bottoms[column],
      left: column * (columnWidth + layout.gap),
      width: columnWidth,
      height,
    };
    bottoms[column] += height + layout.gap;
    return position;
  });
  const height = Math.max(0, ...bottoms) - (photos.length ? layout.gap : 0);
  return (
    <div
      className={className ? `discovery-photo-grid ${className}` : 'discovery-photo-grid'}
      ref={grid}
      style={{ height }}
    >
      {photos.map((photo, index) => {
        const label = photo.caption || t.profileUi.photo;
        const tileProps = {
          className: 'discovery-photo',
          style: positions[index],
          'aria-label': label,
        };
        const content = (
          <PhotoGridImage
            key={`${photo.url}:${photo.thumbnailUrl ?? ''}`}
            photo={photo}
            label={label}
            width={columnWidth}
          />
        );
        return onOpenPhoto ? (
          <button key={photo.id} type="button" {...tileProps} onClick={() => onOpenPhoto(index)}>
            {content}
          </button>
        ) : (
          <Link
            key={photo.id}
            {...tileProps}
            to={`/portfolios/${photo.portfolioId}/photos/${photo.id}${project ? `?project=${encodeURIComponent(project)}` : ''}`}
          >
            {content}
          </Link>
        );
      })}
    </div>
  );
}
