import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { CatalogService } from '@frameroom/shared';
import { Action, Modal, QueryState } from '../../components/ui';
import { currency } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { isOptimisticId } from '../../lib/optimistic-cache';
import { ServiceForm } from './ProviderForms';

export function AddPersonalService() {
  const t = useStrings();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Action onClick={() => setOpen(true)}>{t.studio.newService}</Action>
      {open && (
        <Modal title={t.studio.newService} onClose={() => setOpen(false)}>
          <ServiceForm onDone={() => setOpen(false)} />
        </Modal>
      )}
    </>
  );
}

export function PersonalServices({ showCreate = true }: { showCreate?: boolean }) {
  const t = useStrings();
  const query = useApi<CatalogService[]>('/v1/me/services');
  const services = query.data?.filter((item) => item.ownerType === 'photographer');
  if (!showCreate && !query.error && !services?.length) return null;
  return (
    <section className="profile-section">
      <div className="row wrap">
        <h2>{t.studio.services}</h2>
        {showCreate && <AddPersonalService />}
      </div>
      <QueryState query={query} />
      {services?.length === 0 && <p className="profile-empty">{t.profileUi.noServices}</p>}
      <div className="owned-service-grid">
        {services?.map((service) => (
          <article className="owned-service-card" key={service.id}>
            <div className="owned-service-card-heading">
              <h3>{service.name}</h3>
              <span className="owned-service-status">
                {service.isActive ? t.studio.active : t.studio.inactive}
              </span>
            </div>
            <div className="owned-service-details">
              <strong>
                {currency(service.price)} /{' '}
                {t.workspaceUi[`unit_${service.billingUnit ?? 'package'}`]}
              </strong>
              <span>
                {service.durationMinutes} {t.provider.minutes}
              </span>
              <span>{t.genreLabels[service.genre]}</span>
            </div>
            {!isOptimisticId(service.id) && (
              <div className="row wrap">
                <Link className="button-link" to={`/portfolio/services/${service.id}/edit`}>
                  {t.studio.editService}
                </Link>
                {service.isActive && (
                  <Link className="button-link" to={`/services/${service.id}`}>
                    {t.serviceUi.view}
                  </Link>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
