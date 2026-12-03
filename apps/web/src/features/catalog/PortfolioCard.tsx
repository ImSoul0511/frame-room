import { useState } from 'react';
import { useApi } from '../../lib/hooks';
import type { Image, Portfolio } from '../../lib/types';
import { MediaCard } from './MediaCard';

export function EditablePortfolioCard({
  portfolio,
}: {
  portfolio: Portfolio & { coverUrl: string };
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const originalUrl = portfolio.coverUrl;
  const needsFallback = failed.includes(originalUrl);
  const detail = useApi<{ images: Image[] }>(`/v1/me/portfolios/${portfolio.id}`, needsFallback);
  const coverUrl = needsFallback
    ? detail.data?.images.find(({ url }) => url?.trim() && !failed.includes(url))?.url
    : originalUrl;
  if (!coverUrl) return null;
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
