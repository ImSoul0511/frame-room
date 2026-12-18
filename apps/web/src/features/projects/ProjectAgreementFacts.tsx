import { Icon } from '@astryxdesign/core/Icon';
import type { BriefContent } from '@frameroom/shared';
import type { SVGProps } from 'react';
import { useStrings } from '../../lib/i18n';

function CameraIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M4 7h4l2-2h4l2 2h4a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}

function LocationIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M19 10c0 5-7 10-7 10S5 15 5 10a7 7 0 1 1 14 0Z" />
      <circle cx="12" cy="10" r="2.3" />
    </svg>
  );
}

export function ProjectAgreementFacts({
  scope,
  start,
  end,
  people,
}: {
  scope: NonNullable<BriefContent['requirements']>;
  start?: string;
  end?: string;
  people?: number;
}) {
  const t = useStrings();
  const genre = t.genreLabels[scope.genre];
  const details = [
    { label: t.workspaceUi.genre, value: genre, icon: CameraIcon },
    { label: t.workspaceUi.location, value: scope.location, icon: LocationIcon },
    { label: t.booking.start, value: start, icon: 'calendar' as const },
    { label: t.booking.end, value: end, icon: 'calendar' as const },
    { label: t.workspaceUi.shootSize, value: people },
  ].filter(({ value }) => value != null && value !== '');
  const metrics = [
    { label: t.workspaceUi.photos, value: scope.photoCount },
    { label: t.workspaceUi.retouched, value: scope.retouchedCount },
    { label: t.workspaceUi.revisions, value: scope.revisionLimit },
  ].filter(({ value }) => value != null);

  return (
    <>
      <h4>{t.workspaceUi.shootDetails}</h4>
      {details.length > 0 && (
        <dl className="project-agreement-info">
          {details.map(({ label, value, icon }) => (
            <div key={label}>
              <dt>
                {icon && <Icon icon={icon} size="sm" />}
                {label}
              </dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {metrics.length > 0 && <h4>{t.workspaceUi.deliveryDetails}</h4>}
      {metrics.length > 0 && (
        <dl className="project-agreement-metrics">
          {metrics.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <h4>{t.workspaceUi.additionalNotes}</h4>
      <dl className="project-agreement-crew">
        <dt>{t.workspaceUi.crew}</dt>
        <dd className="project-description">
          {!scope.crew || /^(không có|none)$/i.test(scope.crew.trim())
            ? t.workspaceUi.noCrew
            : scope.crew}
        </dd>
        {scope.notes && (
          <>
            <dt>{t.workspaceUi.notes}</dt>
            <dd className="project-description">{scope.notes}</dd>
          </>
        )}
      </dl>
    </>
  );
}
