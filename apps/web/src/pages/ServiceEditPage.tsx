import { BackControl } from '../components/BackControl';
import { Link, useParams, useNavigate } from 'react-router-dom';
import type { CatalogService } from '@frameroom/shared';
import { PageHeading, QueryState } from '../components/ui';
import { ServiceForm } from '../features/catalog/ProviderForms';
import { ServiceOptions } from '../features/catalog/ServiceOptions';
import { useApi } from '../lib/hooks';
import { useStrings } from '../lib/i18n';

export function ServiceEditPage() {
  const navigate = useNavigate();
  const t = useStrings();
  const { id = '' } = useParams();
  const services = useApi<CatalogService[]>('/v1/me/services');
  const service = services.data?.find(
    (item) => item.id === id && item.ownerType === 'photographer',
  );
  return (
    <>
      <PageHeading
        title={t.studio.editService}
        subtitle={service?.name}
        action={
          <div className="row wrap">
            {service ? (
              <Link className="button-link" to={`/services/${service.id}`}>
                {t.serviceUi.view}
              </Link>
            ) : null}
            <BackControl to="/service-packages" label={t.workspaceUi.personalPackages} />
          </div>
        }
      />
      {services.isPending || services.error ? <QueryState query={services} /> : null}
      {services.isSuccess && !service ? <p role="alert">{t.errors.not_found}</p> : null}
      {service ? (
        <div className="service-edit-layout">
          <section className="service-edit-panel">
            <ServiceForm
              key={service.id}
              initial={service}
              onCancel={() => navigate('/service-packages')}
            />
          </section>
          <ServiceOptions
            service={service}
            onRemoved={() => navigate('/service-packages', { replace: true })}
          />
        </div>
      ) : null}
    </>
  );
}
