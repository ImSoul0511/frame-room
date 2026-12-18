import { Link, useParams, useSearchParams } from 'react-router-dom';
import { idSchema, type CatalogService, type ServiceDetail } from '@frameroom/shared';
import { QueryState } from '../components/ui';
import { PhotoDiscoveryGrid } from '../features/catalog/PhotoDiscoveryGrid';
import { currency } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { useStrings } from '../lib/i18n';

export function ServiceDetailPage() {
  const t = useStrings();
  const { profile } = useAuth();
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const valid = idSchema.safeParse(id).success;
  const detail = useApi<ServiceDetail>(`/v1/services/${id}`, valid);
  const ownServices = useApi<CatalogService[]>(
    '/v1/me/services',
    Boolean(profile?.roles.some((role) => role === 'photographer' || role === 'studio_manager')),
  );
  if (!valid) return <p role="alert">{t.errors.not_found}</p>;
  if (!detail.data || detail.error) return <QueryState query={detail} />;

  const { service, provider, portfolios, addOns } = detail.data;
  const ownService = ownServices.data?.some((item) => item.id === service.id);
  const project = params.get('project');
  const profileQuery = new URLSearchParams({ tab: 'services' });
  const bookingQuery = new URLSearchParams({
    providerType: provider.type,
    providerId: provider.id,
    service: service.id,
  });
  if (project) {
    profileQuery.set('project', project);
    bookingQuery.set('project', project);
  }
  const albumQuery = project ? `?project=${encodeURIComponent(project)}` : '';
  const profilePath = `/providers/${provider.type}/${encodeURIComponent(provider.userName ?? provider.id)}?${profileQuery}`;

  return (
    <article className="service-detail">
      <header className="service-detail-heading">
        <div>
          <Link className="text-button" to={profilePath}>
            {provider.displayName}
            {provider.userName && <small> @{provider.userName}</small>}
          </Link>
          <p className="eyebrow">{t.genreLabels[service.genre]}</p>
          <h1>{service.name}</h1>
          {service.description ? (
            <p className="service-description">{service.description}</p>
          ) : null}
        </div>
        <div className="service-detail-price">
          <p>
            <strong>{currency(service.price)}</strong> /{' '}
            {t.workspaceUi[`unit_${service.billingUnit ?? 'package'}`]}
          </p>
          {ownService ? (
            service.ownerType === 'photographer' && (
              <Link className="button-link" to={`/service-packages/${service.id}/edit`}>
                {t.studio.editService}
              </Link>
            )
          ) : (
            <>
              <Link
                className="button-link"
                to={
                  profile
                    ? profilePath + '&intent=contact&askService=' + service.id
                    : '/auth?next=' +
                      encodeURIComponent(profilePath + '&intent=contact&askService=' + service.id)
                }
              >
                {t.site.askService}
              </Link>
              <Link className="button-link dark" to={`/bookings/new?${bookingQuery}`}>
                {t.provider.book}
              </Link>
            </>
          )}
        </div>
      </header>
      <section className="profile-section">
        <h2>{t.serviceUi.details}</h2>
        <dl className="profile-facts service-detail-facts">
          <div>
            <dt>
              {service.billingUnit && service.billingUnit !== 'package'
                ? t.serviceUi.durationPerUnit
                : t.serviceUi.duration}
            </dt>
            <dd>
              {service.durationMinutes} {t.provider.minutes}
            </dd>
          </div>
          <div>
            <dt>{t.studio.photos}</dt>
            <dd>{service.photoCount}</dd>
          </div>
          <div>
            <dt>{t.studio.retouched}</dt>
            <dd>{service.retouchedCount}</dd>
          </div>
          {service.previewDays != null && (
            <div>
              <dt>{t.workspaceUi.previewDue}</dt>
              <dd>{t.serviceUi.daysAfterShoot(service.previewDays)}</dd>
            </div>
          )}
          {service.selectionDays != null && (
            <div>
              <dt>{t.workspaceUi.selectionDue}</dt>
              <dd>{t.serviceUi.daysAfterShoot(service.selectionDays)}</dd>
            </div>
          )}
          {service.deliveryDays != null && (
            <div>
              <dt>{t.workspaceUi.deliveryDue}</dt>
              <dd>{t.serviceUi.daysAfterShoot(service.deliveryDays)}</dd>
            </div>
          )}
          {service.highlightsDays != null && (
            <div>
              <dt>{t.workspaceUi.highlightsDue}</dt>
              <dd>{t.serviceUi.daysAfterShoot(service.highlightsDays)}</dd>
            </div>
          )}
          {service.proofingMode ? (
            <div>
              <dt>{t.workspaceUi.proofingMode}</dt>
              <dd>{t.workspaceUi[`proof_${service.proofingMode}`]}</dd>
            </div>
          ) : null}
          {service.selectionQuota != null && service.proofingMode !== 'album' ? (
            <div>
              <dt>{t.workspaceUi.quota}</dt>
              <dd>{service.selectionQuota}</dd>
            </div>
          ) : null}
          {service.revisionLimit != null ? (
            <div>
              <dt>{t.workspaceUi.revisions}</dt>
              <dd>{service.revisionLimit}</dd>
            </div>
          ) : null}
        </dl>
      </section>
      {portfolios.length ? (
        <section className="profile-section">
          <h2>{t.serviceUi.examples}</h2>
          {portfolios.map((album) => (
            <section className="service-example-album" key={album.id}>
              <div className="row between wrap">
                <h3>{album.title}</h3>
                <Link className="text-button" to={`/portfolios/${album.id}${albumQuery}`}>
                  {t.serviceUi.viewAlbum}
                </Link>
              </div>
              {album.description ? <p className="muted">{album.description}</p> : null}
              {album.previews.length ? (
                <PhotoDiscoveryGrid
                  className="discovery-photo-grid-compact"
                  photos={album.previews.map((photo) => ({ ...photo, portfolioId: album.id }))}
                />
              ) : null}
            </section>
          ))}
        </section>
      ) : null}
      {addOns.length ? (
        <section className="profile-section">
          <h2>{t.serviceUi.addOns}</h2>
          <ul className="service-detail-add-ons">
            {addOns.map((addOn) => (
              <li key={addOn.id}>
                <div>
                  <h3>{addOn.name}</h3>
                  {addOn.description ? <p>{addOn.description}</p> : null}
                </div>
                <strong>{currency(addOn.price)}</strong>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
