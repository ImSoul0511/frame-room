import type { CreativeProject } from '@frameroom/shared';
import { Link, useParams } from 'react-router-dom';
import { Status } from '../../components/ui';
import { dateTime } from '../../lib/api';
import { useStrings } from '../../lib/i18n';
import { SHOOT_TIME_ZONE } from '../booking/booking-schedule';

export function ProjectRoster({
  project,
  owner,
  selected,
}: {
  project: CreativeProject;
  owner: boolean;
  selected?: string;
}) {
  const t = useStrings();
  const { studioId } = useParams();
  const { roster = [], projectBookings: history = [] } = project;
  if (!project.rosterLockedAt)
    return owner && project.pendingPhotographers ? (
      <p role="status" className="notice">
        {t.errors.roster_pending}
      </p>
    ) : null;
  const base = (studioId ? '/studio/' + studioId : '') + '/projects/' + project.id;
  const open = roster.filter(
    (person) =>
      !history.some(
        (b) =>
          b.providerType === person.providerType &&
          b.providerId === person.providerId &&
          b.status !== 'cancelled' &&
          b.status !== 'rejected',
      ),
  );
  if (history.length < 2 && (!owner || !open.length)) return null;
  return (
    <section className="panel project-roster">
      <div className="row wrap">
        <h2>{t.project.contracts}</h2>
        <span className="status">{t.project.locked}</span>
      </div>
      {owner && <p className="muted">{t.project.lockHint}</p>}
      <ul role="list">
        {owner &&
          open.map((person) => (
            <li key={person.providerType + person.providerId}>
              <div>
                <strong>{person.name}</strong>
                <small>{person.available ? t.project.available : t.project.unavailable}</small>
              </div>
              {person.available && (
                <Link
                  className="button-link"
                  to={
                    '/bookings/new?' +
                    new URLSearchParams({
                      project: project.id,
                      providerType: person.providerType,
                      providerId: person.providerId,
                    })
                  }
                >
                  {t.project.request}
                </Link>
              )}
            </li>
          ))}
        {history.map((b) => (
          <li key={b.id}>
            <div>
              <strong>{b.name}</strong>
              <small>
                {b.serviceName} · {dateTime(b.scheduledStart, undefined, SHOOT_TIME_ZONE)}
              </small>
            </div>
            <Status status={b.status} />
            <Link
              aria-current={selected === b.id ? 'true' : undefined}
              className="text-button"
              to={base + '?booking=' + b.id + '#project-panel-details'}
            >
              {t.messaging.viewBooking}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
