import { Link } from 'react-router-dom';
import type { ServiceDetail } from '@frameroom/shared';
import { useApi } from '../../lib/hooks';
import { useLanguage, useStrings } from '../../lib/i18n';
import { currency } from '../../lib/api';

// Prices are intentionally omitted: a live catalog price is not the historical
// price at the time an existing message was sent.
export function ServiceAttachment({ path, draft = false }: { path: string; draft?: boolean }) {
  const t = useStrings();
  const { language } = useLanguage();
  const id = path.slice('/services/'.length);
  const detail = useApi<ServiceDetail>(`/v1/services/${id}`);
  const service = detail.data?.service;
  const copy =
    language === 'vi'
      ? {
          unavailable: 'Gói này không còn khả dụng hoặc bạn không có quyền xem.',
          current: 'Thông tin gói hiện tại',
          inactive: 'Gói hiện không hoạt động',
        }
      : {
          unavailable: 'This package is no longer available or you cannot access it.',
          current: 'Current package details',
          inactive: 'This package is currently inactive',
        };
  return (
    <div className="messenger-service-attachment">
      {detail.isPending && <small role="status">{t.pending}</small>}
      {!detail.isPending && (detail.isError || !service) && <small>{copy.unavailable}</small>}
      {service?.name && (
        <header>
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="1.6"
            fill="none"
            aria-hidden="true"
          >
            <path d="M3 6h4l2-3h6l2 3h4v14H3z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
          <strong>{service.name}</strong>
        </header>
      )}
      {detail.data?.provider?.displayName && <small>{detail.data.provider.displayName}</small>}
      {service?.isActive === false && <small>{copy.inactive}</small>}
      {!draft && service && <small className="package-current">{copy.current}</small>}
      {!draft && service && (
        <small>
          {t.workspaceUi[`unit_${service.billingUnit ?? 'package'}`]}
          {service.durationMinutes != null && ` · ${service.durationMinutes} ${t.provider.minutes}`}
          {service.genre && t.genreLabels[service.genre] && ` · ${t.genreLabels[service.genre]}`}
        </small>
      )}
      {draft && detail.data?.service && (
        <small>
          {currency(detail.data.service.price)} /{' '}
          {t.workspaceUi[`unit_${detail.data.service.billingUnit ?? 'package'}`]} ·{' '}
          {detail.data.service.durationMinutes} {t.provider.minutes}
        </small>
      )}
      <Link to={path}>
        {t.messaging.viewService}
        <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
