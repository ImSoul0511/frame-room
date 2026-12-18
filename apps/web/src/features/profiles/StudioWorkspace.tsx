import { lazy, type ReactNode } from 'react';
import { Link, Outlet, useMatch, useNavigate, useSearchParams } from 'react-router-dom';
import { UserAvatar } from '../../components/UserAvatar';
import { useStrings } from '../../lib/i18n';
import type { Studio } from '../../lib/types';

const Projects = lazy(() =>
  import('../../pages/ProjectsPage').then((m) => ({ default: m.ProjectsPage })),
);
const Bookings = lazy(() =>
  import('../../pages/BookingsPage').then((m) => ({ default: m.BookingsPage })),
);
const Portfolio = lazy(() =>
  import('../../pages/PortfolioPage').then((m) => ({ default: m.PortfolioPage })),
);
const Messages = lazy(() =>
  import('../messaging/StudioMessages').then((m) => ({ default: m.StudioMessages })),
);

export function StudioWorkspace({
  studio,
  children,
}: {
  studio: Studio;
  children: (tab: string) => ReactNode;
}) {
  const t = useStrings();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const match = useMatch('/studio/:studioId/:section/:id');
  const detail = match?.params.section;
  const manager = studio.role === 'manager';
  const sections = [
    ['dashboard', t.studio.dashboard],
    ...(manager ? [['requests', t.studio.requests]] : []),
    ['bookings', t.workspaceUi.bookings],
    ['services', t.studio.services],
    ['projects', t.nav.projects],
    ['messages', t.workspaceUi.messages],
    ...(manager
      ? [
          ['portfolio', t.workspaceUi.portfolioNav],
          ['team', t.studio.team],
          ['resources', t.studio.resources],
        ]
      : []),
    ['settings', t.workspaceUi.settings],
  ];
  const [tab, title] =
    sections.find(([key]) => key === (detail ?? params.get('tab'))) ?? sections[0];
  return (
    <section className="studio-space" aria-label={t.studioWorkspace}>
      <aside className="studio-rail">
        <div className="studio-identity">
          <UserAvatar name={studio.name} avatarPath={studio.avatarPath} />
          <div>
            <strong title={studio.name}>{studio.name}</strong>
            <small>{manager ? t.studio.manager : t.studio.member}</small>
          </div>
        </div>
        <nav aria-label={t.studioWorkspace}>
          {sections.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              onClick={() =>
                navigate(`/studio/${studio.id}${key === 'dashboard' ? '' : '?tab=' + key}`)
              }
            >
              {label}
            </button>
          ))}
        </nav>
        <Link to="/studio">{t.studioList} →</Link>
      </aside>
      <div className="studio-body" key={match?.pathname ?? tab}>
        {tab !== 'dashboard' && tab !== 'settings' && (
          <p className="eyebrow">
            {studio.name} · {t.studioWorkspace}
          </p>
        )}
        {detail && detail !== tab ? (
          <p role="alert">{t.errors.not_found}</p>
        ) : detail ? (
          <Outlet />
        ) : tab === 'bookings' || tab === 'requests' ? (
          <Bookings studio={studio} requests={tab === 'requests'} />
        ) : tab === 'projects' ? (
          <Projects studio={studio} />
        ) : tab === 'portfolio' ? (
          <Portfolio studio={studio} />
        ) : tab === 'messages' ? (
          <Messages studio={studio} />
        ) : (
          <>
            {tab !== 'dashboard' && tab !== 'team' && tab !== 'settings' && <h1>{title}</h1>}
            {children(tab)}
          </>
        )}
      </div>
    </section>
  );
}
