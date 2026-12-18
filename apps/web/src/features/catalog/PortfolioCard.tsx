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
  return (
    <PortfolioCard
      edit
      portfolio={{ ...portfolio, coverUrl: coverUrl ?? null }}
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
    <div className="portfolio-post-card">
      {!edit && portfolio.ownerName && (
        <div className="portfolio-card-author">
          <span aria-hidden="true">{portfolio.ownerName.slice(0, 1)}</span>
          {portfolio.ownerName}
        </div>
      )}
      <MediaCard
        portfolio={portfolio}
        title={portfolio.title}
        description={portfolio.description}
        image={portfolio.coverUrl}
        onImageError={onImageError}
        edit={edit}
      />
      {!edit && <strong className="portfolio-card-title">{portfolio.title}</strong>}
    </div>
  );
}
