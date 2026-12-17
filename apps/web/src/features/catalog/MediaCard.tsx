import { useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FittedImage } from '../../components/FittedImage';
import { useStrings } from '../../lib/i18n';
import type { Portfolio } from '../../lib/types';
import { isOptimisticId } from '../../lib/optimistic-cache';

export function MediaCard({
  portfolio,
  image,
  title,
  description,
  onOpen,
  onImageError,
  photoId,
  destination,
  edit = false,
  deferImage = false,
  prioritizeImage = false,
}: {
  portfolio: Pick<Portfolio, 'id' | 'title'> &
    Partial<Pick<Portfolio, 'status' | 'ownerName' | 'studioId'>>;
  image?: string | null;
  title?: string;
  description?: string;
  onOpen?: () => void;
  onImageError?: (url: string) => void;
  photoId?: string;
  destination?: string;
  edit?: boolean;
  deferImage?: boolean;
  prioritizeImage?: boolean;
}) {
  const t = useStrings();
  const captionId = useId();
  const [params] = useSearchParams();
  const [failedSrc, setFailedSrc] = useState<string>();
  const project = params.get('project');
  const context = project ? `?project=${encodeURIComponent(project)}` : '';
  const albumUrl = `/portfolios/${portfolio.id}${photoId ? `/photos/${photoId}` : ''}${edit ? '?edit=1' : context}`;
  const imageLabel = title || description || portfolio.title;
  const visual = (
    <>
      {deferImage ? null : image && image !== failedSrc ? (
        <FittedImage
          src={image}
          alt={imageLabel}
          loading={prioritizeImage ? 'eager' : 'lazy'}
          fetchPriority={prioritizeImage ? 'high' : undefined}
          decoding="async"
          onError={() => {
            if (onImageError) onImageError(image);
            else setFailedSrc(image);
          }}
        />
      ) : (
        <span className="image-unavailable">
          {edit ? t.workspaceUi.noCover : t.discovery.noImage}
        </span>
      )}
      {description || edit ? (
        <span className="media-card-caption" id={captionId}>
          {edit ? <strong>{portfolio.title}</strong> : null}
          {edit && portfolio.status ? (
            <small className="muted">
              {[portfolio.ownerName, t.portfolio[portfolio.status]].filter(Boolean).join(' · ')}
            </small>
          ) : null}
          {description ? <span>{description}</span> : null}
        </span>
      ) : null}
    </>
  );
  return (
    <article className="media-card collection-card">
      {onOpen ? (
        <button
          className="media-card-image collection-image"
          onClick={onOpen}
          aria-label={`${t.view} · ${imageLabel}`}
          aria-describedby={description || edit ? captionId : undefined}
        >
          {visual}
        </button>
      ) : (
        <Link
          className="media-card-image collection-image"
          to={
            destination ??
            (edit && portfolio.studioId
              ? `/studio/${portfolio.studioId}/portfolio/${portfolio.id}`
              : albumUrl)
          }
          aria-disabled={isOptimisticId(portfolio.id)}
          tabIndex={isOptimisticId(portfolio.id) ? -1 : undefined}
          aria-label={imageLabel}
          aria-describedby={description || edit ? captionId : undefined}
        >
          {visual}
        </Link>
      )}
    </article>
  );
}
