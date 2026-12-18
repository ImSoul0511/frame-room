import type { ReactNode, SVGProps } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@astryxdesign/core/Card';
import { Icon, type IconProps } from '@astryxdesign/core/Icon';
import type { Booking, CreativeProject } from '@frameroom/shared';
import type { Studio } from '../../lib/types';
import { useLanguage, useStrings } from '../../lib/i18n';
import { useApi } from '../../lib/hooks';
import { currency } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { isOptimisticId } from '../../lib/optimistic-cache';
import { QueryState, Status } from '../../components/ui';
import { UserAvatar } from '../../components/UserAvatar';
import { SHOOT_TIME_ZONE } from '../booking/booking-schedule';
import { belongsToStudio } from '../projects/project-list';

type Summary = { stats: { bookings: number; completed: number; completedValue: string | number } };

function Banknote(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <circle cx="12" cy="12" r="3" />
      <path d="M5 12h2m10 0h2" />
    </svg>
  );
}

function Folder(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M2.5 6a2 2 0 0 1 2-2H9l3 3h7.5a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2zM3 10h18" />
    </svg>
  );
}

function Metrics({ stats }: Summary) {
  const t = useStrings();
  const metrics = [
    { label: t.workspaceUi.bookings, value: stats.bookings, icon: 'calendar' },
    { label: t.studio.completed, value: stats.completed, icon: 'checkDouble' },
    { label: t.studio.value, value: currency(Number(stats.completedValue)), icon: Banknote },
  ] as const;
  return (
    <div className="stats-grid">
      {metrics.map(({ label, value, icon }) => (
        <Card key={label} className="studio-metric">
          <div>{label}</div>
          <span className="studio-symbol">
            <Icon icon={icon} size="md" />
          </span>
          <strong>{value}</strong>
        </Card>
      ))}
    </div>
  );
}

function DashboardPanel({
  title,
  to,
  action,
  agenda,
  children,
}: {
  title: string;
  to: string;
  action: string;
  agenda?: boolean;
  children: ReactNode;
}) {
  return (
    <Card
      role="region"
      aria-label={title}
      className={agenda ? 'studio-dashboard-panel studio-agenda-panel' : 'studio-dashboard-panel'}
      padding={0}
    >
      <div className="studio-dashboard-panel-heading">
        <h2>
          {title}
          {agenda && <small>UTC+7</small>}
        </h2>
        <Link className="studio-dashboard-action" to={to}>
          {action} <Icon icon="chevronRight" size="sm" />
        </Link>
      </div>
      {children}
    </Card>
  );
}

function EmptySummary({
  icon,
  title,
  description,
}: {
  icon: IconProps['icon'];
  title: string;
  description: string;
}) {
  return (
    <div className="studio-dashboard-empty" role="status">
      <span className="studio-symbol">
        <Icon icon={icon} size="lg" />
      </span>
      <div>
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
    </div>
  );
}

function BookingAgenda({ items, base }: { items: Booking[]; base: string }) {
  const { language } = useLanguage();
  const locale = language === 'vi' ? 'vi-VN' : 'en-GB';
  const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: SHOOT_TIME_ZONE });
  const time = new Intl.DateTimeFormat(locale, {
    timeStyle: 'short',
    hourCycle: 'h23',
    timeZone: SHOOT_TIME_ZONE,
  });
  return (
    <ol className="studio-agenda" role="list">
      {items.map((booking) => {
        const start = new Date(booking.scheduledStart);
        return (
          <li key={booking.id}>
            <Link to={base + '/bookings/' + booking.id} className="studio-agenda-entry">
              <time dateTime={booking.scheduledStart}>
                {day.format(start)}
                <span>
                  <Icon icon="clock" size="sm" />
                  {time.format(start)}
                </span>
              </time>
              <div>
                <strong>{booking.serviceName}</strong>
                {booking.clientName && <span>{booking.clientName}</span>}
              </div>
              <Status status={booking.status} />
              <Icon icon="chevronRight" size="sm" color="secondary" />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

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
  const visible = projects.isSuccess
    ? projects.data
        .filter(
          (p) =>
            belongsToStudio(p, studio.id) &&
            !isOptimisticId(p.id) &&
            !p.archived &&
            (manager || p.bookingStatus !== 'pending') &&
            !['completed', 'cancelled', 'rejected'].includes(p.bookingStatus ?? ''),
        )
        .slice(0, 3)
    : [];
  const scoped = (b: Booking) =>
    b.studioId === studio.id && b.clientId !== session?.user.id && !isOptimisticId(b.id);
  const byStart = (a: Booking, b: Booking) =>
    Date.parse(a.scheduledStart) - Date.parse(b.scheduledStart) || a.id.localeCompare(b.id);
  const upcoming = bookings.isSuccess
    ? bookings.data
        .filter((b) => scoped(b) && b.status === 'confirmed')
        .sort(byStart)
        .slice(0, 5)
    : [];
  const requests = pending.isSuccess
    ? pending.data
        .filter((b) => scoped(b) && b.status === 'pending')
        .sort(byStart)
        .slice(0, 3)
    : [];
  const stats = dashboard.isSuccess ? dashboard.data.stats : undefined;
  return (
    <div className="studio-operations studio-dashboard">
      <header className="studio-dashboard-identity">
        <UserAvatar name={studio.name} avatarPath={studio.avatarPath} />
        <div>
          <p className="eyebrow">{t.studioWorkspace}</p>
          <h1>{studio.name}</h1>
        </div>
        <div className="studio-dashboard-actions">
          <Link
            className="studio-dashboard-action"
            target="_blank"
            rel="noopener noreferrer"
            to={'/providers/studio/' + encodeURIComponent(studio.userName ?? studio.id)}
          >
            <Icon icon="externalLink" size="sm" /> {t.profileUi.publicProfile}
          </Link>
          <Link className="studio-dashboard-action" to={base + '?tab=settings'}>
            <Icon icon="wrench" size="sm" /> {t.workspaceUi.settings}
          </Link>
        </div>
      </header>
      {manager && (
        <>
          <QueryState query={dashboard} />
          {stats?.bookings != null && stats.completed != null && stats.completedValue != null && (
            <Metrics stats={stats} />
          )}
        </>
      )}
      <DashboardPanel
        agenda
        title={manager ? t.studio.upcoming : t.studio.assignedShoots}
        to={base + '?tab=bookings'}
        action={t.studio.viewBookings}
      >
        <QueryState query={bookings} />
        {bookings.isSuccess &&
          (upcoming.length ? (
            <BookingAgenda items={upcoming} base={base} />
          ) : (
            <EmptySummary
              icon="calendar"
              title={t.studio.noUpcoming}
              description={manager ? t.studio.upcomingHint : t.studio.assignmentHint}
            />
          ))}
      </DashboardPanel>
      <div className="studio-dashboard-secondary">
        {manager && (
          <DashboardPanel
            title={t.studio.requests}
            to={base + '?tab=requests'}
            action={t.studio.viewRequests}
          >
            <QueryState query={pending} />
            {pending.isSuccess &&
              (requests.length ? (
                <BookingAgenda items={requests} base={base} />
              ) : (
                <EmptySummary
                  icon="clock"
                  title={t.studio.noPending}
                  description={t.studio.requestsHint}
                />
              ))}
          </DashboardPanel>
        )}
        <DashboardPanel
          title={t.studio.activeProjects}
          to={base + '?tab=projects'}
          action={t.studio.viewProjects}
        >
          <QueryState query={projects} />
          {projects.isSuccess && !visible.length && (
            <EmptySummary
              icon={Folder}
              title={t.studio.noActiveProjects}
              description={t.studio.projectsHint}
            />
          )}
          {visible.map((p) => (
            <Link className="studio-work-row" key={p.id} to={base + '/projects/' + p.id}>
              <span className="studio-symbol">
                <Icon icon={Folder} size="md" />
              </span>
              <div>
                <strong>{p.title}</strong>
                {p.bookingStatus && <Status status={p.bookingStatus} />}
              </div>
              <Icon icon="chevronRight" size="sm" color="secondary" />
            </Link>
          ))}
        </DashboardPanel>
      </div>
    </div>
  );
}
