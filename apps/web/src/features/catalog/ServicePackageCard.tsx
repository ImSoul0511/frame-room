import type { ReactNode } from 'react';
import type { Service } from '@frameroom/shared';
import { currency } from '../../lib/api';
import { useStrings } from '../../lib/i18n';

export function ServiceActivity({ active }: { active: boolean }) {
  const t = useStrings();
  return (
    <span className="owned-service-status" data-status={active ? 'active' : 'paused'}>
      {active ? t.studio.active : t.studio.inactive}
    </span>
  );
}

export function ServicePackageCard({
  service,
  edit,
  view,
  showStatus = true,
  showGenre = false,
}: {
  service: Service;
  edit?: ReactNode;
  view?: ReactNode;
  showStatus?: boolean;
  showGenre?: boolean;
}) {
  const t = useStrings();
  return (
    <article className="owned-service-card">
      <div className="owned-service-card-heading">
        <h3>{service.name}</h3>
        {edit && <div className="owned-service-edit">{edit}</div>}
      </div>
      {service.description && <p>{service.description}</p>}
      <div className="owned-service-details">
        <div className="owned-service-info">
          <div className="owned-service-facts">
            <div className="owned-service-price">
              <strong>{currency(service.price)}</strong>{' '}
              <span>/ {t.workspaceUi[`unit_${service.billingUnit ?? 'package'}`]}</span>
            </div>
            <span className="owned-service-duration">
              <svg
                aria-hidden="true"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {service.durationMinutes} {t.provider.minutes}
            </span>
            {showGenre && <span>{t.genreLabels[service.genre]}</span>}
          </div>
          {view}
        </div>
        {showStatus && <ServiceActivity active={service.isActive} />}
      </div>
    </article>
  );
}
