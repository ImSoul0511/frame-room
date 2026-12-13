import { Link } from 'react-router-dom';
import { useStrings } from '../../lib/i18n';
import { useState } from 'react';
import { useApi } from '../../lib/hooks';
import type { Image, Portfolio } from '../../lib/types';
import { isOptimisticId } from '../../lib/optimistic-cache';
import { MediaCard } from './MediaCard';

export function EditablePortfolioCard({ portfolio }: { portfolio: Portfolio }) {
  const [failed, setFailed] = useState<string[]>([]);
  const t = useStrings();
  const originalUrl = portfolio.coverUrl?.trim() ?? '';
  const needsFallback = failed.includes(originalUrl);
  const detail = useApi<{ images: Image[] }>(`/v1/me/portfolios/${portfolio.id}`, needsFallback);
  const coverUrl = needsFallback
    ? detail.data?.images.find(({ url }) => url?.trim() && !failed.includes(url))?.url
    : originalUrl;
  if (isOptimisticId(portfolio.id))
    return (
      <div className="panel portfolio-placeholder" role="status">
        {portfolio.title} · {t.pending}
      </div>
    );
  if (!coverUrl)
    return (
      <Link className="panel portfolio-placeholder" to={`/portfolios/${portfolio.id}?edit=1`}>
        <strong>{portfolio.title}</strong>
        <small className="muted">
          {[portfolio.ownerName, t.portfolio[portfolio.status]].filter(Boolean).join(' · ')}
        </small>
      </Link>
    );
  return (
    <PortfolioCard
      edit
      portfolio={{ ...portfolio, coverUrl }}
      onImageError={(url) => setFailed((previous) => [...previous, url])}
    />
  );
}

export function PortfolioCard({
  portfolio,
  edit,
  onImageError,
}: {
  portfolio: Portfolio;
  edit?: boolean;
  onImageError?: (url: string) => void;
}) {
  return (
    <MediaCard
      portfolio={portfolio}
      title={portfolio.title}
      description={portfolio.description}
      image={portfolio.coverUrl}
      onImageError={onImageError}
      edit={edit}
    />
  );
}
