import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { CatalogService } from '@frameroom/shared';
import { Action, Modal, QueryState } from '../../components/ui';
import { useApi } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { isOptimisticId } from '../../lib/optimistic-cache';
import { ServiceForm } from './ProviderForms';
import { ServicePackageCard } from './ServicePackageCard';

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

export function PersonalServices({ standalone = false }: { standalone?: boolean }) {
  const t = useStrings();
  const query = useApi<CatalogService[]>('/v1/me/services');
  const services = query.data?.filter((item) => item.ownerType === 'photographer');

  return (
    <section className="profile-section">
      <div className="row wrap">
        {standalone ? <h1>{t.workspaceUi.personalPackages}</h1> : <h2>{t.studio.services}</h2>}
        <AddPersonalService />
      </div>
      <QueryState query={query} />
      {services?.length === 0 && <p className="profile-empty">{t.profileUi.noServices}</p>}
      <div className="owned-service-grid">
        {services?.map((service) => (
          <ServicePackageCard
            key={service.id}
            service={service}
            showGenre
            edit={
              !isOptimisticId(service.id) && (
                <Link className="button-link" to={`/service-packages/${service.id}/edit`}>
                  {t.studio.editService}
                </Link>
              )
            }
            view={
              !isOptimisticId(service.id) &&
              service.isActive && (
                <Link className="text-button" to={`/services/${service.id}`}>
                  {t.serviceUi.view}
                </Link>
              )
            }
          />
        ))}
      </div>
    </section>
  );
}
