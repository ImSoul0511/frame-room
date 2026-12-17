import { Link } from 'react-router-dom';
import type { Booking, CreativeProject } from '@frameroom/shared';
import type { Studio } from '../../lib/types';
import { useStrings } from '../../lib/i18n';
import { useApi } from '../../lib/hooks';
import { currency, dateTime } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { isOptimisticId } from '../../lib/optimistic-cache';
import { QueryState } from '../../components/ui';
import { BookingCalendar } from '../booking/BookingCalendar';
import { SHOOT_TIME_ZONE } from '../booking/booking-schedule';
import { belongsToStudio } from '../projects/project-list';

type Summary = { stats: { bookings: number; completed: number; completedValue: string | number } };

export function StudioDashboard({ studio }: { studio: Studio }) {
  const t = useStrings();
  const { session } = useAuth();
  const manager = studio.role === 'manager';
  const base = '/studio/' + studio.id;
  const dashboard = useApi<Summary>(`/v1/studios/${studio.id}/dashboard`, manager, 30000);
  const bookings = useApi<Booking[]>(
    `/v1/bookings?studioId=${studio.id}&studioStatus=upcoming`,
    true,
    30000,
  );
  const pending = useApi<Booking[]>(
    `/v1/bookings?studioId=${studio.id}&studioStatus=pending`,
    manager,
    30000,
  );
  const projects = useApi<CreativeProject[]>(
    `/v1/creative-projects?studioId=${studio.id}`,
    true,
    30000,
  );
  const visible =
    projects.isSuccess &&
    projects.data.filter((p) => belongsToStudio(p, studio.id) && !isOptimisticId(p.id)).slice(0, 3);
  const scoped = (b: Booking) =>
    b.studioId === studio.id && b.clientId !== session?.user.id && !isOptimisticId(b.id);
  const upcoming =
    bookings.isSuccess &&
    bookings.data
      .filter(scoped)
      .filter((b) => b.status === 'confirmed')
      .sort((a, b) => Date.parse(a.scheduledStart) - Date.parse(b.scheduledStart))
      .slice(0, 3);
  const requests = pending.isSuccess
    ? pending.data
        .filter(scoped)
        .filter((b) => b.status === 'pending')
        .slice(0, 3)
    : [];
  const stats = dashboard.isSuccess ? dashboard.data.stats : undefined;
  const row = (b: Booking) => (
    <Link key={b.id} to={base + '/bookings/' + b.id} className="studio-work-row">
      <strong>{b.serviceName}</strong>
      <span>
        {[b.clientName, dateTime(b.scheduledStart, undefined, SHOOT_TIME_ZONE)]
          .filter(Boolean)
          .join(' · ')}
      </span>
    </Link>
  );
  return (
    <div className="studio-operations">
      <header className="row between wrap">
        <div>
          <p className="eyebrow">{t.studio.dashboard}</p>
          <h1>{studio.name}</h1>
        </div>
        <Link
          className="button-link"
          target="_blank"
          rel="noopener noreferrer"
          to={'/providers/studio/' + (studio.userName ?? studio.id)}
        >
          {t.studio.preview} ↗
        </Link>
      </header>
      {manager && (
        <>
          <QueryState query={dashboard} />
          {stats &&
            stats.bookings != null &&
            stats.completed != null &&
            stats.completedValue != null && (
              <div className="stats-grid">
                <article>
                  <span>{t.booking.title}</span>
                  <strong>{stats.bookings}</strong>
                </article>
                <article>
                  <span>{t.studio.completed}</span>
                  <strong>{stats.completed}</strong>
                </article>
                <article>
                  <span>{t.studio.value}</span>
                  <strong>{currency(Number(stats.completedValue))}</strong>
                </article>
              </div>
            )}
        </>
      )}
      <div className="studio-work-grid">
        <section className="panel">
          <h2>{manager ? t.studio.upcoming : t.studio.assignedShoots} · UTC+7</h2>
          <QueryState
            query={bookings}
            empty={!upcoming || !upcoming.length}
            emptyMessage={t.studio.noUpcoming}
          />
          {upcoming && upcoming.map(row)}
          {manager && <QueryState query={pending} />}
          {manager && requests.length ? (
            <>
              <h3>{t.studio.requests}</h3>
              {requests.map(row)}
            </>
          ) : null}
        </section>
        <section className="panel">
          <h2>{t.nav.projects}</h2>
          <QueryState query={projects} empty={!visible || !visible.length} />
          {visible &&
            visible.map((p) => (
              <Link className="studio-work-row" key={p.id} to={base + '/projects/' + p.id}>
                <strong>{p.title}</strong>
                {p.bookingStatus && <span>{t.statuses[p.bookingStatus]}</span>}
              </Link>
            ))}
        </section>
      </div>
      <BookingCalendar studioId={studio.id} readOnly={!manager} />
    </div>
  );
}
