import { Link, useSearchParams } from 'react-router-dom';
import { QueryState } from '../../components/ui';
import { useApi } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { PhotoDiscoveryGrid, type DiscoveryPhoto } from '../catalog/PhotoDiscoveryGrid';
import { authorPhotos } from '../catalog/photo-links';

const featuredCount = 6;

export function ProviderWorks({ type, id }: { type: 'photographer' | 'studio'; id: string }) {
  const t = useStrings();
  const [params] = useSearchParams();
  // One extra result tells us whether the full gallery has more to show.
  const search = new URLSearchParams({
    [type + 'Id']: id,
    sort: 'newest',
    page: '1',
    pageSize: String(featuredCount + 1),
  });
  const query = useApi<DiscoveryPhoto[]>(`/v1/photos?${search}`, true, undefined, 30_000);
  const photos = query.data ?? [];
  return (
    <section className="profile-section featured-works">
      <h2>{t.provider.portfolios}</h2>
      <QueryState query={query} />
      {query.isSuccess && !photos.length && <p className="profile-empty">{t.profileUi.noWork}</p>}
      {photos.length > 0 && (
        <PhotoDiscoveryGrid photos={photos.slice(0, featuredCount)} maxHeightRatio={1.5} />
      )}
      {photos.length > featuredCount && (
        <Link
          className="featured-all text-button"
          to={authorPhotos(type, id, params.get('project'), {})}
        >
          {t.site.viewAllPhotos} <span aria-hidden="true">→</span>
        </Link>
      )}
    </section>
  );
}
