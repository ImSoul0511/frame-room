import { currency } from '../../lib/format';
import { useStrings } from '../../lib/i18n';
import type { Workspace } from '../../lib/types';
import { BookingTimeRange } from '../booking/BookingTimeRange';
import { ProjectProviderIdentity } from './ProjectProviderIdentity';

export function ProjectOverview({ workspace: w }: { workspace: Workspace }) {
  const t = useStrings();
  const b = w.booking;
  const leadId = b.assignedPhotographerId ?? b.photographerId;
  const photographers = w.photographers ?? [];
  const lead = photographers.find((person) => person.id === leadId);
  const team = lead ? [lead, ...photographers.filter((person) => person !== lead)] : photographers;

  return (
    <dl className="project-overview-facts">
      {team.length ? (
        <div>
          <dt>{t.photographer}</dt>
          <dd className="project-provider-list">
            {team.map((person) => (
              <ProjectProviderIdentity
                key={person.id}
                id={person.id}
                name={person.displayName}
                type="photographer"
              />
            ))}
          </dd>
        </div>
      ) : null}
      <div>
        <dt>{t.workspaceUi.projectShootTime}</dt>
        <dd>
          <BookingTimeRange start={b.scheduledStart} end={b.scheduledEnd} />
        </dd>
      </div>
      {Boolean(w.resources?.length) && (
        <div>
          <dt>{t.studio.resources}</dt>
          <dd>{w.resources.map((resource) => resource.name).join(', ')}</dd>
        </div>
      )}
      <div className="project-price">
        <dt>{t.booking.price}</dt>
        <dd>{currency(b.totalPrice)}</dd>
      </div>
    </dl>
  );
}
