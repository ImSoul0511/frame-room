import type { CreativeProject } from '@frameroom/shared';
import type { ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { Status } from '../../components/ui';
import { useLanguage, useStrings } from '../../lib/i18n';
import type { Workspace } from '../../lib/types';
import { bookingStatusLabel, workspaceProofingStage } from '../booking/booking-status';
import { ProjectProviderIdentity } from './ProjectProviderIdentity';
import { projectBookingCounts } from './booking-summary';

export function ProjectHeader({
  project,
  workspace,
  action,
  summarizeBookings = false,
}: {
  project: CreativeProject;
  workspace?: Workspace;
  action?: ReactNode;
  summarizeBookings?: boolean;
}) {
  const t = useStrings();
  const { language } = useLanguage();
  const { studioId: activeStudio } = useParams();
  const booking = workspace?.booking;
  const status = summarizeBookings ? undefined : (booking?.status ?? project.bookingStatus);
  const label = workspace
    ? bookingStatusLabel(
        t,
        { status: workspace.booking.status, proofingStage: workspaceProofingStage(workspace) },
        workspace.isClient,
      )
    : status && t.statuses[status];
  const serviceName = summarizeBookings
    ? undefined
    : (booking?.serviceName ?? project.sentInvitation?.serviceName);
  const studioName = summarizeBookings
    ? undefined
    : (workspace?.studioName ?? project.serviceStudioName);
  const studioId = summarizeBookings ? undefined : booking?.studioId;
  const bookings = project.projectBookings ?? [];
  const { completed, ongoing } = projectBookingCounts(bookings);

  return (
    <header className="page-heading project-heading">
      <div className="project-heading-copy">
        <div className="project-heading-title">
          <p className="eyebrow">
            {t.eyebrow} / {activeStudio ? t.nav.studio : t.personal}
          </p>
          {project.archived && <span className="status">{t.project.archived}</span>}
          {status ? (
            <Status status={status} label={label ?? undefined} />
          ) : !project.bookingId && !project.rosterLockedAt ? (
            <Status status="draft" label={t.workspaceUi.projectUnbooked} />
          ) : null}
        </div>
        <h1>{project.title}</h1>
        {summarizeBookings && (
          <p>
            {language === 'vi'
              ? `${completed} lịch chụp hoàn tất · ${ongoing} lịch đang thực hiện`
              : `${completed} completed bookings · ${ongoing} ongoing bookings`}
          </p>
        )}
        {serviceName && <strong className="project-heading-meta">{serviceName}</strong>}
        {(project.studioName || studioName) && (
          <div className="project-heading-studios">
            {project.studioName && (!studioName || project.studioId !== studioId) && (
              <div>
                <span className="project-field-label">{t.nav.studio}</span>
                {project.studioId ? (
                  <ProjectProviderIdentity
                    id={project.studioId}
                    name={project.studioName}
                    type="studio"
                  />
                ) : (
                  <strong>{project.studioName}</strong>
                )}
              </div>
            )}
            {studioName && (
              <div>
                <span className="project-field-label">{t.workspaceUi.fulfilledBy}</span>
                {studioId ? (
                  <ProjectProviderIdentity id={studioId} name={studioName} type="studio" />
                ) : (
                  <strong>{studioName}</strong>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {action}
    </header>
  );
}
