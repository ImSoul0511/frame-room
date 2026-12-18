import { BackControl } from '../components/BackControl';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { idSchema, type CatalogService, type ServiceDetail } from '@frameroom/shared';
import { QueryState } from '../components/ui';
import { UserAvatar } from '../components/UserAvatar';
import { PhotoDiscoveryGrid } from '../features/catalog/PhotoDiscoveryGrid';
import { ServiceActivity } from '../features/catalog/ServicePackageCard';
import { currency } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useApi } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
import type { ProviderDetail, Studio } from '../lib/types';
import './service-detail.css';

type ManagedAddOn = ServiceDetail['addOns'][number] & { isActive: boolean };

function ServiceFacts({ values }: { values: [string, string | number][] }) {
  return (
    <dl className="service-detail-facts">
      {values.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function previousPublicPage(value: unknown, providerPaths: string[]) {
  if (typeof value !== 'string' || value.includes('\\')) return undefined;
  const path = value.split(/[?#]/, 1)[0];
  if (['/explore', '/photographers', '/studios', ...providerPaths].includes(path)) return value;
}

export function ServiceDetailPage() {
  const t = useStrings();
  const { profile, loading, profileLoading } = useAuth();
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const { state } = useLocation();
  const valid = idSchema.safeParse(id).success;
  const project = params.get('project');
  const canManagePackages = Boolean(
    valid && profile?.roles.some((role) => role === 'photographer' || role === 'studio_manager'),
  );
  const detail = useApi<ServiceDetail>(`/v1/services/${id}`, valid);
  const ownServices = useApi<CatalogService[]>('/v1/me/services', canManagePackages);
  const ownService =
    canManagePackages && !ownServices.error
      ? ownServices.data?.find((item) => item.id === id)
      : undefined;
  const service = ownService ?? (!detail.error ? detail.data?.service : undefined);
  const studioId = ownService?.studioId;
  const studios = useApi<Studio[]>('/v1/me/studios', Boolean(studioId));
  const studio = studios.data?.find((item) => item.id === studioId && item.role === 'manager');
  const managedAddOns = useApi<ManagedAddOn[]>(
    `/v1/me/services/${id}/add-ons`,
    Boolean(ownService),
  );

  const publicDetail = !detail.error ? detail.data : undefined;
  const type = service?.ownerType;
  const providerId = publicDetail?.provider.id ?? service?.photographerId ?? service?.studioId;
  const publicProfile = useApi<ProviderDetail>(
    `/v1/${type === 'studio' ? 'studios' : 'photographers'}/${providerId}`,
    Boolean(providerId),
  );
  const providerName =
    publicDetail?.provider.displayName ??
    publicProfile.data?.provider.displayName ??
    studio?.name ??
    (type === 'photographer' && ownService ? profile?.displayName : undefined);
  const userName =
    publicDetail?.provider.userName ??
    publicProfile.data?.userName ??
    studio?.userName ??
    (type === 'photographer' && ownService ? profile?.userName : undefined);
  const avatarPath =
    publicProfile.data?.avatarPath ??
    studio?.avatarPath ??
    (type === 'photographer' && ownService ? profile?.avatarPath : undefined);
  const projectQuery = project ? `?project=${encodeURIComponent(project)}` : '';
  const profileRoot = providerId ? `/providers/${type}/` : '';
  const providerPath = providerId ? profileRoot + encodeURIComponent(userName ?? providerId) : '';
  const profileQuery = new URLSearchParams({ tab: 'services' });
  if (project) profileQuery.set('project', project);
  const profilePath = providerPath && `${providerPath}?${profileQuery}`;
  const studioPath = studioId ? `/studio/${studioId}?tab=services` : undefined;
  const managementPath = ownService ? (studioPath ?? '/service-packages') : undefined;
  const backPath =
    managementPath ??
    previousPublicPage(
      state?.serviceBack,
      providerId ? [providerPath, profileRoot + providerId] : [],
    ) ??
    (profilePath || '/explore' + projectQuery);
  const back = <BackControl to={backPath} />;

  if (!valid)
    return (
      <div className="service-detail">
        {back}
        <p role="alert">{t.errors.not_found}</p>
      </div>
    );
  if (loading || profileLoading || (canManagePackages && ownServices.isPending))
    return (
      <div className="service-detail">
        <p className="loading" role="status">
          {t.pending}
        </p>
      </div>
    );
  if (!service)
    return (
      <div className="service-detail">
        {back}
        <QueryState query={detail} />
      </div>
    );

  const bookingQuery = new URLSearchParams({
    providerType: publicDetail?.provider.type ?? service.ownerType,
    providerId: providerId ?? '',
    service: service.id,
  });
  if (project) bookingQuery.set('project', project);
  const contactPath = profilePath + '&intent=contact&askService=' + service.id;
  const editPath = studioPath
    ? studioPath + '&editService=' + service.id
    : `/service-packages/${service.id}/edit`;
  const facts: [string, string | number][] = [
    [
      service.billingUnit && service.billingUnit !== 'package'
        ? t.serviceUi.durationPerUnit
        : t.serviceUi.duration,
      `${service.durationMinutes} ${t.provider.minutes}`,
    ],
    [t.studio.photos, service.photoCount],
    [t.studio.retouched, service.retouchedCount],
  ];
  if (service.selectionQuota != null && service.proofingMode !== 'album')
    facts.push([t.workspaceUi.quota, service.selectionQuota]);
  if (service.revisionLimit != null) facts.push([t.workspaceUi.revisions, service.revisionLimit]);
  if (service.proofingMode)
    facts.push([t.workspaceUi.proofingMode, t.workspaceUi[`proof_${service.proofingMode}`]]);

  const deadlines = (
    [
      [t.packages.previewDeadline, service.previewDays],
      [t.packages.selectionDeadline, service.selectionDays],
      [t.packages.deliveryDeadline, service.deliveryDays],
      [t.packages.highlightsDeadline, service.highlightsDays],
    ] as const
  ).flatMap(([label, days]): [string, string][] =>
    days == null ? [] : [[label, t.serviceUi.daysAfterShoot(days)]],
  );
  const portfolios = publicDetail?.portfolios ?? [];
  const addOns = ownService
    ? managedAddOns.error
      ? []
      : (managedAddOns.data ?? [])
    : (publicDetail?.addOns ?? []);

  return (
    <article className="service-detail">
      {back}
      <header className="service-detail-panel service-detail-heading">
        <div className="service-detail-summary">
          {providerName && (
            <Link className="service-detail-provider" to={profilePath}>
              <UserAvatar name={providerName} avatarPath={avatarPath} />
              <span>
                <strong>{providerName}</strong>
                {userName && <small>@{userName}</small>}
              </span>
            </Link>
          )}
          <p className="eyebrow">{t.genreLabels[service.genre]}</p>
          <div className="service-detail-title">
            <h1>{service.name}</h1>
            {ownService && <ServiceActivity active={ownService.isActive} />}
          </div>
          {service.description && <p className="service-description">{service.description}</p>}
        </div>
        <div className="service-detail-price">
          <p>
            <strong>{currency(service.price)}</strong> /{' '}
            {t.workspaceUi[`unit_${service.billingUnit ?? 'package'}`]}
          </p>
          <div className="service-detail-actions">
            {ownService ? (
              <Link className="button-link dark" to={editPath}>
                {t.studio.editService}
              </Link>
            ) : (
              <>
                <Link
                  className="button-link"
                  to={profile ? contactPath : '/auth?next=' + encodeURIComponent(contactPath)}
                >
                  {t.site.askService}
                </Link>
                <Link className="button-link dark" to={`/bookings/new?${bookingQuery}`}>
                  {t.provider.book}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      <section className="service-detail-panel">
        <h2>{t.serviceUi.details}</h2>
        <ServiceFacts values={facts} />
      </section>
      {deadlines.length > 0 && (
        <section className="service-detail-panel service-detail-deadlines">
          <h2>{t.packages.deadlines}</h2>
          <ServiceFacts values={deadlines} />
        </section>
      )}
      <section className="service-detail-panel">
        <h2>{t.serviceUi.addOns}</h2>
        {ownService && <QueryState query={managedAddOns} />}
        {addOns.length > 0 ? (
          <ul className="service-detail-add-ons">
            {addOns.map((addOn) => (
              <li key={addOn.id}>
                <div>
                  <h3>{addOn.name}</h3>
                  {addOn.description && <p>{addOn.description}</p>}
                </div>
                <div className="service-detail-add-on-value">
                  <strong>{currency(addOn.price)}</strong>
                  {ownService && 'isActive' in addOn && (
                    <ServiceActivity active={addOn.isActive === true} />
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          (!ownService || managedAddOns.isSuccess) && (
            <p className="muted service-detail-empty">{t.serviceUi.noAddOns}</p>
          )
        )}
      </section>
      {portfolios.length > 0 && (
        <section className="service-detail-panel">
          <h2>{t.serviceUi.examples}</h2>
          {portfolios.map((album) => (
            <section className="service-example-album" key={album.id}>
              <div className="row between wrap">
                <h3>{album.title}</h3>
                <Link className="text-button" to={`/portfolios/${album.id}${projectQuery}`}>
                  {t.serviceUi.viewAlbum}
                </Link>
              </div>
              {album.description && <p className="muted">{album.description}</p>}
              {album.previews.length > 0 && (
                <PhotoDiscoveryGrid
                  className="discovery-photo-grid-compact"
                  photos={album.previews.map((photo) => ({ ...photo, portfolioId: album.id }))}
                />
              )}
            </section>
          ))}
        </section>
      )}
    </article>
  );
}
