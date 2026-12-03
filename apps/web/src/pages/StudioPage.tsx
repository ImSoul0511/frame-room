import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  lookupEmailSchema,
  type CatalogService,
  type Booking,
  type OwnPhotographer,
} from '@frameroom/shared';
import type { Studio, Member, Resource } from '../lib/types';
import { api, post, patch, currency, dateTime, RequestError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { isOptimisticId } from '../lib/optimistic-cache';
import { useApi, useTask } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
import {
  Action,
  Area,
  Feedback,
  Field,
  Form,
  Modal,
  PageHeading,
  QueryState,
  Select,
} from '../components/ui';
import { PhotographerForm, ServiceForm } from '../features/catalog/ProviderForms';
import { AddOnEditor } from '../features/catalog/ServiceAddOnEditor';
import { GenreChoices } from '../features/catalog/GenreChoices';
import { ProvinceSelect } from '../features/catalog/ProvinceSelect';
import { AvailabilitySetting } from '../features/booking/Availability';
import { AccountLookup } from '../components/AccountLookup';
import { openChat, useTeamConversations } from '../features/messaging/inbox-data';

export function StudioPage() {
  const t = useStrings();
  const studios = useApi<Studio[]>('/v1/me/studios');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [discard, setDiscard] = useState(false);
  const [selectedGenres, setSelectedGenres] = useState<OwnPhotographer['genres']>(['portrait']);
  const nav = useNavigate();
  const client = useQueryClient();
  const create = useTask(
    async () => {
      const studio = await post<Studio>('/v1/studios', {
        name,
        description,
        city,
        address,
        contactEmail,
        genres: selectedGenres,
      });
      await client.invalidateQueries({ queryKey: ['api'] });
      await client.invalidateQueries({ queryKey: ['profile'] });
      nav(`/studio/${studio.id}`);
    },
    { onMutate: () => setOpen(false), onError: () => setOpen(true) },
  );
  return (
    <>
      <PageHeading
        title={t.studio.title}
        subtitle={t.studio.subtitle}
        action={
          <Action pending={create.isPending} onClick={() => setOpen(true)}>
            {t.studio.new}
          </Action>
        }
      />
      <QueryState query={studios} empty={studios.data?.length === 0} />
      <div className="project-grid">
        {studios.data?.map((s) => (
          <Link
            key={s.id}
            to={`/studio/${s.id}`}
            className="studio-card"
            aria-disabled={isOptimisticId(s.id)}
            tabIndex={isOptimisticId(s.id) ? -1 : undefined}
          >
            <span className="studio-monogram">{s.name.slice(0, 1)}</span>
            <h2>{s.name}</h2>
            <p>{s.city}</p>
            <span className="status">
              {s.role === 'manager' ? t.studio.manager : t.studio.member}
            </span>
          </Link>
        ))}
      </div>
      {open ? (
        <Modal
          title={t.studio.new}
          onClose={() => {
            if (create.isPending) return;
            if (
              name ||
              description ||
              city ||
              address ||
              contactEmail ||
              selectedGenres.length !== 1 ||
              selectedGenres[0] !== 'portrait'
            )
              setDiscard(true);
            else setOpen(false);
          }}
        >
          {discard ? (
            <div>
              <p>{t.workspaceUi.discardedDraft}</p>
              <Action
                onClick={() => {
                  setName('');
                  setDescription('');
                  setCity('');
                  setAddress('');
                  setContactEmail('');
                  setSelectedGenres(['portrait']);
                  setDiscard(false);
                  setOpen(false);
                }}
              >
                {t.delete}
              </Action>
              <Action secondary onClick={() => setDiscard(false)}>
                {t.continue}
              </Action>
            </div>
          ) : (
            <Form onSubmit={() => create.mutate()}>
              <Field label={t.studio.name} value={name} onChange={setName} required />
              <Area label={t.studio.description} value={description} onChange={setDescription} />
              <ProvinceSelect value={city} onChange={setCity} required />
              <Field label={t.workspaceUi.address} value={address} onChange={setAddress} required />
              <Field
                label={t.workspaceUi.contactInfo}
                type="email"
                value={contactEmail}
                onChange={setContactEmail}
                required
              />
              <GenreChoices value={selectedGenres} onChange={setSelectedGenres} />
              <Feedback error={create.error} />
              <Action type="submit" pending={create.isPending} disabled={!selectedGenres.length}>
                {t.studio.new}
              </Action>
            </Form>
          )}
        </Modal>
      ) : null}
    </>
  );
}
export function StudioDetailPage() {
  const t = useStrings();
  const { id = '' } = useParams();
  const studios = useApi<Studio[]>('/v1/me/studios');
  const studio = studios.data?.find((s) => s.id === id);
  if (!studios.data) return <QueryState query={studios} />;
  if (!studio) return <p>{t.errors.not_found}</p>;
  return (
    <>
      <PageHeading title={studio.name} subtitle={`${studio.city} · ${t.studio.subtitle}`} />
      <StudioTeamChat key={studio.id} studioId={studio.id} />
      {studio.role === 'manager' ? (
        <StudioManager key={studio.id} studio={studio} />
      ) : (
        <StudioMember key={studio.id} studioId={studio.id} />
      )}
    </>
  );
}

function StudioTeamChat({ studioId }: { studioId: string }) {
  const t = useStrings();
  const groups = useTeamConversations();
  const group = groups.data?.find((conversation) => conversation.studioId === studioId);
  if (!group) return <QueryState query={groups} empty emptyMessage={t.messaging.noStudioGroup} />;
  return (
    <div className="studio-team-chat">
      <Action secondary onClick={() => openChat({ id: group.id, kind: 'studio_team' })}>
        {t.messaging.openWorkGroup}
      </Action>
    </div>
  );
}

function StudioMember({ studioId }: { studioId: string }) {
  const t = useStrings();
  const { session } = useAuth();
  const navigate = useNavigate();
  const leave = useTask(async () => {
    await api(`/v1/studios/${studioId}/members/${session!.user.id}`, { method: 'DELETE' });
    navigate('/studio');
  });
  return (
    <section className="panel">
      <Link className="button-link" to="/bookings">
        {t.booking.title}
      </Link>
      <Action secondary pending={leave.isPending} onClick={() => leave.mutate()}>
        {t.studio.leave}
      </Action>
      <Feedback error={leave.error} />
    </section>
  );
}
function StudioManager({ studio }: { studio: Studio }) {
  const t = useStrings();
  const { session } = useAuth();
  const nav = useNavigate();
  const [tab, setTab] = useState('dashboard');
  const [creatingPhotographer, setCreatingPhotographer] = useState(false);
  const [modal, setModal] = useState<'service' | 'resource' | null>(null);
  const [editing, setEditing] = useState<CatalogService>();
  const [inviteId, setInviteId] = useState('');
  const [search, setSearch] = useState('');
  const [memberToRemove, setMemberToRemove] = useState<Member>();
  const [role, setRole] = useState('photographer');
  const [resourceName, setResourceName] = useState('');
  const [resourceType, setResourceType] = useState('room');
  const team = useApi<Member[]>(`/v1/studios/${studio.id}/team`);
  const managerCount = team.data?.filter((member) => member.role === 'manager').length ?? 0;
  const selfMember = team.data?.find((member) => member.userId === session?.user.id);
  const isLastManager = (member: Member) => member.role === 'manager' && managerCount <= 1;
  const resources = useApi<Resource[]>(`/v1/studios/${studio.id}/resources`);
  const services = useApi<CatalogService[]>('/v1/me/services');
  const invitationSearch = `/v1/studios/${studio.id}/invitable-photographers`;
  const dashboard = useApi<{
    stats: { bookings: number; completed: number; completedValue: string };
    upcoming: Booking[];
  }>(`/v1/studios/${studio.id}/dashboard`);
  const invite = useTask(async () => {
    await post(`/v1/studios/${studio.id}/invitations`, { photographerId: inviteId, role });
    setInviteId('');
    setSearch('');
  });
  const resource = useTask(async () => {
    await post(`/v1/studios/${studio.id}/resources`, {
      name: resourceName,
      type: resourceType,
      description: '',
    });
    setModal(null);
    setResourceName('');
  });
  const change = useTask(async (v: { id: string; role?: string }) =>
    v.role
      ? patch(`/v1/studios/${studio.id}/members/${v.id}`, { role: v.role })
      : api(`/v1/studios/${studio.id}/members/${v.id}`, { method: 'DELETE' }),
  );
  const leave = useTask(async () => {
    await api(`/v1/studios/${studio.id}/members/${session!.user.id}`, { method: 'DELETE' });
    nav('/studio');
  });
  const removalBlocked =
    change.error instanceof RequestError &&
    ['active_booking_assignments', 'active_assignment'].includes(change.error.reason);
  const affected = useApi<{ id: string; serviceName: string; scheduledStart: string }[]>(
    `/v1/studios/${studio.id}/members/${memberToRemove?.userId}/active-bookings`,
    Boolean(memberToRemove && removalBlocked),
  );
  return (
    <>
      <div className="tabs">
        {(['dashboard', 'team', 'services', 'resources'] as const).map((k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
            {t.studio[k]}
          </button>
        ))}
      </div>
      <Feedback error={change.error ?? leave.error} />
      {tab === 'dashboard' ? (
        <>
          <AvailabilitySetting type="studio" id={studio.id} />
          <div className="row wrap">
            <Link className="button-link" to={`/portfolio/new?studio=${studio.id}`}>
              {t.portfolio.new}
            </Link>
            <Link className="button-link" to={`/providers/studio/${studio.id}`}>
              {t.discovery.viewProfile}
            </Link>
          </div>
          <QueryState query={dashboard} />
          <div className="stats-grid">
            <article>
              <span>{t.booking.title}</span>
              <strong>{dashboard.data?.stats.bookings ?? 0}</strong>
            </article>
            <article>
              <span>{t.studio.completed}</span>
              <strong>{dashboard.data?.stats.completed ?? 0}</strong>
            </article>
            <article>
              <span>{t.studio.value}</span>
              <strong>{currency(Number(dashboard.data?.stats.completedValue ?? 0))}</strong>
            </article>
          </div>
          <section className="panel">
            <h2>{t.studio.upcoming}</h2>
            {dashboard.data?.upcoming.map((b) => (
              <Link className="list-row" key={b.id} to={`/bookings/${b.id}`}>
                <strong>{b.serviceName}</strong>
                <span>{dateTime(b.scheduledStart)}</span>
              </Link>
            ))}
          </section>
        </>
      ) : null}
      {tab === 'team' ? (
        <div className="two-col">
          <section className="panel">
            <h2>{t.studio.team}</h2>
            {selfMember?.role === 'manager' ? (
              <div className="studio-role-summary">
                <h3>{t.workspaceUi.managerRoleTitle}</h3>
                <p className="muted">
                  {selfMember.photographerId
                    ? t.workspaceUi.managerPhotographerReady
                    : t.workspaceUi.managerPhotographerMissing}
                </p>
                {!selfMember.photographerId ? (
                  <Action
                    secondary
                    onClick={() => {
                      change.reset();
                      leave.reset();
                      setCreatingPhotographer(true);
                    }}
                  >
                    {t.workspaceUi.createPhotographerProfile}
                  </Action>
                ) : null}
              </div>
            ) : null}
            <QueryState query={team} />
            {team.data?.map((m) => (
              <div className="member-row" key={m.userId}>
                <div>
                  <strong>{m.displayName}</strong>
                  <small>
                    @{m.userName} ·{' '}
                    {m.role === 'manager' && m.photographerId
                      ? t.workspaceUi.managerAndPhotographer
                      : t.studio[m.role === 'manager' ? 'manager' : 'member']}
                  </small>
                </div>
                <div className="row wrap">
                  <button
                    className="text-button"
                    disabled={
                      change.isPending ||
                      leave.isPending ||
                      isLastManager(m) ||
                      (m.role === 'manager' && !m.photographerId)
                    }
                    title={isLastManager(m) ? t.errors.last_manager_protected : undefined}
                    onClick={() =>
                      change.mutate({
                        id: m.userId,
                        role: m.role === 'manager' ? 'photographer' : 'manager',
                      })
                    }
                  >
                    {m.role === 'manager' ? t.studio.demote : t.studio.promote}
                  </button>
                  <button
                    className="text-button"
                    disabled={change.isPending || leave.isPending || isLastManager(m)}
                    title={isLastManager(m) ? t.errors.last_manager_protected : undefined}
                    onClick={() => {
                      change.reset();
                      setMemberToRemove(m);
                    }}
                  >
                    {t.studio.remove}
                  </button>
                </div>
              </div>
            ))}
            {selfMember && isLastManager(selfMember) && (
              <p className="muted">{t.errors.last_manager_protected}</p>
            )}
            <Action
              secondary
              pending={leave.isPending}
              disabled={
                !team.isSuccess ||
                change.isPending ||
                Boolean(selfMember && isLastManager(selfMember))
              }
              onClick={() => leave.mutate()}
            >
              {t.studio.leave}
            </Action>
          </section>
          <section className="panel">
            <h2>{t.studio.invite}</h2>
            <Form
              onSubmit={() => {
                if (inviteId && !invite.isPending) invite.mutate();
              }}
            >
              <AccountLookup
                label={t.studio.findPhotographer}
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setInviteId('');
                  invite.reset();
                }}
                onSelect={(candidate) => {
                  setSearch(`${candidate.displayName} · @${candidate.userName}`);
                  setInviteId(candidate.id);
                }}
                scope={invitationSearch}
                search={(term, signal) => {
                  const email = lookupEmailSchema.safeParse(term);
                  if (!email.success && term.length > 100) return Promise.resolve([]);
                  return api<{ id: string; displayName: string; userName: string }[]>(
                    email.success
                      ? invitationSearch
                      : `${invitationSearch}?${new URLSearchParams({ term })}`,
                    email.success
                      ? { signal, method: 'POST', body: JSON.stringify({ email: email.data }) }
                      : { signal },
                  );
                }}
                emptyMessage={t.studio.noInvitablePhotographers}
                selected={Boolean(inviteId)}
                disabled={invite.isPending}
              />
              <Select label={t.role} value={role} onChange={setRole}>
                <option value="photographer">{t.studio.member}</option>
                <option value="manager">{t.studio.manager}</option>
              </Select>
              <Feedback error={invite.error} success={invite.isSuccess ? t.saved : null} />
              <Action type="submit" pending={invite.isPending} disabled={!inviteId}>
                {t.studio.invite}
              </Action>
            </Form>
          </section>
        </div>
      ) : null}
      {memberToRemove ? (
        <Modal title={t.workspaceUi.removeMember} onClose={() => setMemberToRemove(undefined)}>
          <p>
            {memberToRemove.displayName} · @{memberToRemove.userName}
          </p>
          <p>{t.workspaceUi.removeMemberNote}</p>
          <Feedback error={change.error} />
          {removalBlocked ? <QueryState query={affected} /> : null}
          {removalBlocked
            ? affected.data?.map((booking) => (
                <Link key={booking.id} className="list-row" to={`/bookings/${booking.id}`}>
                  {booking.serviceName} · {dateTime(booking.scheduledStart)}
                </Link>
              ))
            : null}
          <Action
            pending={change.isPending}
            onClick={() =>
              change.mutate(
                { id: memberToRemove.userId },
                { onSuccess: () => setMemberToRemove(undefined) },
              )
            }
          >
            {t.workspaceUi.removeMember}
          </Action>
        </Modal>
      ) : null}
      {creatingPhotographer && !selfMember?.photographerId && (
        <Modal
          title={t.workspaceUi.photographerProfileTitle}
          onClose={() => setCreatingPhotographer(false)}
        >
          <PhotographerForm />
        </Modal>
      )}
      {tab === 'services' ? (
        <>
          <Action
            onClick={() => {
              setEditing(undefined);
              setModal('service');
            }}
          >
            {t.studio.newService}
          </Action>
          <QueryState
            query={services}
            empty={services.data?.filter((service) => service.studioId === studio.id).length === 0}
          />
          <div className="owned-service-grid studio-service-grid">
            {services.data
              ?.filter((s) => s.studioId === studio.id)
              .map((s) => (
                <article className="owned-service-card" key={s.id}>
                  <div className="owned-service-card-heading">
                    <h3>{s.name}</h3>
                    <Action
                      secondary
                      onClick={() => {
                        setEditing(s);
                        setModal('service');
                      }}
                    >
                      {t.workspaceUi.edit}
                    </Action>
                  </div>
                  {s.description ? <p>{s.description}</p> : null}
                  <div className="owned-service-details">
                    <strong>{currency(s.price)}</strong>
                    <span>
                      {t.studio.duration}: {s.durationMinutes}
                    </span>
                  </div>
                  <div className="service-add-ons">
                    <h3>{t.studio.addOn}</h3>
                    <AddOnEditor serviceId={s.id} />
                  </div>
                </article>
              ))}
          </div>
        </>
      ) : null}
      {tab === 'resources' ? (
        <>
          <Action onClick={() => setModal('resource')}>{t.studio.newResource}</Action>
          {resources.data?.map((r) => (
            <div className="list-row" key={r.id}>
              <strong>{r.name}</strong>
              <span>{t.studio[r.type]}</span>
              <ResourceToggle resource={r} />
            </div>
          ))}
        </>
      ) : null}
      {modal === 'service' ? (
        <Modal title={t.studio.services} onClose={() => setModal(null)}>
          <ServiceForm studioId={studio.id} initial={editing} onDone={() => setModal(null)} />
        </Modal>
      ) : modal === 'resource' ? (
        <Modal
          title={t.studio.newResource}
          pending={resource.isPending}
          onClose={() => setModal(null)}
        >
          <Form onSubmit={() => resource.mutate()}>
            <Field label={t.studio.resources} value={resourceName} onChange={setResourceName} />
            <Select label={t.studio.resources} value={resourceType} onChange={setResourceType}>
              <option value="room">{t.studio.room}</option>
              <option value="equipment">{t.studio.equipment}</option>
            </Select>
            <Feedback error={resource.error} />
            <Action type="submit" pending={resource.isPending}>
              {t.create}
            </Action>
          </Form>
        </Modal>
      ) : null}
    </>
  );
}
function ResourceToggle({ resource: r }: { resource: Resource }) {
  const t = useStrings();
  const task = useTask(async () =>
    patch(`/v1/resources/${r.id}`, {
      name: r.name,
      type: r.type,
      description: r.description,
      isActive: !r.isActive,
    }),
  );
  return (
    <>
      <Action
        secondary
        pending={task.isPending}
        disabled={isOptimisticId(r.id)}
        onClick={() => task.mutate()}
      >
        {r.isActive ? t.studio.active : t.studio.inactive}
      </Action>
      <Feedback error={task.error} />
    </>
  );
}
