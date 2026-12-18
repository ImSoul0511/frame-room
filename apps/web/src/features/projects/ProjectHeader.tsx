import type { CreativeProject } from '@frameroom/shared';
import type { ReactNode } from 'react';
import { Botanical } from '../../components/Botanical';
import { Status } from '../../components/ui';
import { useStrings } from '../../lib/i18n';
import type { Workspace } from '../../lib/types';
import { bookingStatusLabel, workspaceProofingStage } from '../booking/booking-status';
import { ProjectProviderIdentity } from './ProjectProviderIdentity';

export function ProjectHeader({
  project,
  workspace,
  role,
  action,
}: {
  project: CreativeProject;
  workspace?: Workspace;
  role: string;
  action?: ReactNode;
}) {
  const t = useStrings();
  const booking = workspace?.booking;
  const status = booking?.status ?? project.bookingStatus;
  const label = workspace
    ? bookingStatusLabel(
        t,
        { status: workspace.booking.status, proofingStage: workspaceProofingStage(workspace) },
        workspace.isClient,
      )
    : status && t.statuses[status];
  const serviceName = booking?.serviceName ?? project.sentInvitation?.serviceName;
  const studioName = workspace?.studioName ?? project.serviceStudioName;
  const studioId = booking?.studioId;

  return (
    <header className="page-heading project-heading">
      <Botanical className="page-heading-flower" />
      <div className="project-heading-copy">
        <p className="eyebrow">
          {t.eyebrow} / {t.personal}
        </p>
        <div className="project-heading-title">
          <h1>{project.title}</h1>
          {status ? (
            <Status status={status} label={label ?? undefined} />
          ) : !project.bookingId && !project.rosterLockedAt ? (
            <Status status="draft" label={t.workspaceUi.projectUnbooked} />
          ) : null}
        </div>
        <div className="project-heading-meta">
          {serviceName && <strong>{serviceName}</strong>}
          <span>
            {studioId || studioName || project.studioId ? t.nav.studio : t.messaging.personal}
          </span>
          <span>{t.workspaceUi.yourRole.replace('{role}', role)}</span>
        </div>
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
