import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  lookupEmailSchema,
  profileInputSchema,
  type CatalogService,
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
import { BookingCalendar } from '../features/booking/BookingCalendar';
import { AccountLookup } from '../components/AccountLookup';
import { StudioProfileHeader } from '../features/profiles/StudioProfileHeader';

export function StudioPage() {
  const t = useStrings();
  const studios = useApi<Studio[]>('/v1/me/studios');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [userName, setUserName] = useState('');
  const handle = profileInputSchema.shape.userName.safeParse(userName);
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
        userName: handle.data,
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
      <StudioInvitations />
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
            {s.userName && (
              <small className="muted" style={{ overflowWrap: 'anywhere' }}>
                @{s.userName}
              </small>
            )}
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
              userName ||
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
                  setUserName('');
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
              <Field
                label={t.workspaceUi.studioUsername}
                value={userName}
                onChange={(value) => {
                  setUserName(value);
                  create.reset();
                }}
                description={t.workspaceUi.studioUsernameHint}
                error={userName.trim() && !handle.success ? t.profileUi.usernameHint : undefined}
              />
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
              <Action
                type="submit"
                pending={create.isPending}
                disabled={!selectedGenres.length || (!!userName.trim() && !handle.success)}
              >
                {t.studio.new}
              </Action>
            </Form>
          )}
        </Modal>
      ) : null}
    </>
  );
}

type StudioInvitation = {
  id: string;
  studioId: string;
  studioName: string;
  inviterName: string;
  role: 'manager' | 'photographer';
  status: 'pending' | 'accepted' | 'declined' | 'revoked';
};

function StudioInvitations() {
  const t = useStrings();
  const client = useQueryClient();
  const navigate = useNavigate();
  const invitations = useApi<StudioInvitation[]>('/v1/me/invitations', true, 30000);
  const respond = useTask(
    async ({
      invitation,
      status,
    }: {
      invitation: StudioInvitation;
      status: 'accepted' | 'declined';
    }) => {
      await patch(`/v1/invitations/${invitation.id}`, { status });
      if (status === 'accepted') {
        await Promise.all([
          client.invalidateQueries({ queryKey: ['profile'] }),
          client.invalidateQueries({
            predicate: ({ queryKey }) => queryKey[2] === '/v1/me/studios',
          }),
        ]);
        navigate(`/studio/${invitation.studioId}`);
      }
    },
  );
  const pending = invitations.data?.filter((item) => item.status === 'pending') ?? [];
  if (!pending.length && !invitations.error && !respond.error) return null;
  return (
    <section className="panel" id="studio-invitations">
      <h2>{t.studio.invitations}</h2>
      <QueryState query={invitations} />
      <Feedback error={respond.error} />
      {pending.map((invitation) => (
        <div className="member-row" key={invitation.id}>
          <div>
            <strong>{invitation.studioName}</strong>
            <small>
              {[
                t.studio[invitation.role === 'manager' ? 'manager' : 'member'],
                invitation.inviterName,
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </div>
          <div className="row member-row-actions">
            <Action
              disabled={respond.isPending}
              onClick={() => respond.mutate({ invitation, status: 'accepted' })}
            >
              {t.studio.accept}
            </Action>
            <Action
              secondary
              disabled={respond.isPending}
              onClick={() => respond.mutate({ invitation, status: 'declined' })}
            >
              {t.studio.decline}
            </Action>
          </div>
        </div>
      ))}
    </section>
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
      <StudioProfileHeader studio={studio} />
      {studio.role === 'manager' ? (
        <StudioManager key={studio.id} studio={studio} />
      ) : (
        <StudioMember key={studio.id} studio={studio} />
      )}
    </>
  );
}

function StudioMember({ studio }: { studio: Studio }) {
  const t = useStrings();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [confirmLeave, setConfirmLeave] = useState(false);
  const leave = useTask(async () => {
    await api(`/v1/studios/${studio.id}/members/${session!.user.id}`, { method: 'DELETE' });
    navigate('/studio');
  });
  const location = [studio.address, studio.district, studio.city].filter(Boolean).join(', ');
  return (
    <>
      <section className="panel">
        <div className="row between wrap">
          <h2>{t.studio.info}</h2>
          <span className="status">{t.studio.member}</span>
        </div>
        <dl className="profile-facts">
          {location ? (
            <div>
              <dt>{t.workspaceUi.address}</dt>
              <dd>{location}</dd>
            </div>
          ) : null}
          {studio.contactEmail ? (
            <div>
              <dt>{t.workspaceUi.contactInfo}</dt>
              <dd>
                <a href={`mailto:${studio.contactEmail}`}>{studio.contactEmail}</a>
              </dd>
            </div>
          ) : null}
          {studio.genres?.length ? (
            <div>
              <dt>{t.workspaceUi.genre}</dt>
              <dd>
                {studio.genres
                  .map((genre) => t.genreLabels[genre as keyof typeof t.genreLabels])
                  .filter(Boolean)
                  .join(', ')}
              </dd>
            </div>
          ) : null}
        </dl>
      </section>
      <BookingCalendar studioId={studio.id} readOnly />
      <Action
        secondary
        onClick={() => {
          leave.reset();
          setConfirmLeave(true);
        }}
      >
        {t.studio.leave}
      </Action>
      {confirmLeave ? (
        <Modal
          title={t.studio.leave}
          onClose={() => {
            if (!leave.isPending) setConfirmLeave(false);
          }}
        >
          <p>{t.studio.leaveConfirm}</p>
          <Feedback error={leave.error} />
          <div className="row wrap">
            <Action secondary disabled={leave.isPending} onClick={() => setConfirmLeave(false)}>
              {t.cancel}
            </Action>
            <Action pending={leave.isPending} onClick={() => leave.mutate()}>
              {t.studio.leave}
            </Action>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
function StudioUsername({ studio }: { studio: Studio }) {
  const t = useStrings();
  const client = useQueryClient();
  const [value, setValue] = useState<string | null>(null);
  const parsed = profileInputSchema.shape.userName.safeParse(value);
  const save = useTask(async (userName: string) => {
    await patch(`/v1/studios/${studio.id}`, { userName });
    await client.invalidateQueries({ queryKey: ['api'] });
    setValue(null);
  });
  return (
    <>
      <Action
        secondary
        onClick={() => {
          save.reset();
          setValue(studio.userName ?? '');
        }}
      >
        {t.workspaceUi.editStudioUsername}
      </Action>
      {value !== null && (
        <Modal
          title={t.workspaceUi.editStudioUsername}
          pending={save.isPending}
          onClose={() => setValue(null)}
        >
          <Form
            onSubmit={() => {
              if (parsed.success && parsed.data !== studio.userName) save.mutate(parsed.data);
            }}
          >
            <Field
              label={t.workspaceUi.studioUsername}
              value={value}
              required
              disabled={save.isPending}
              onChange={(next) => {
                setValue(next);
                save.reset();
              }}
              description={t.profileUi.usernameHint}
              error={!parsed.success ? t.profileUi.usernameHint : undefined}
            />
            {parsed.success && (
              <p className="muted" style={{ overflowWrap: 'anywhere' }}>
                /providers/studio/{parsed.data}
              </p>
            )}
            <Feedback error={save.error} />
            <Action
              type="submit"
              pending={save.isPending}
              disabled={!parsed.success || parsed.data === studio.userName}
            >
              {t.save}
            </Action>
          </Form>
        </Modal>
      )}
    </>
  );
}
function StudioManager({ studio }: { studio: Studio }) {
  const t = useStrings();
  const client = useQueryClient();
  const { session } = useAuth();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = ['team', 'services', 'resources'].includes(params.get('tab') ?? '')
    ? params.get('tab')
    : 'dashboard';
  const setTab = (value: string) => {
    const next = new URLSearchParams(params);
    next.set('tab', value);
    setParams(next);
  };
  const [creatingPhotographer, setCreatingPhotographer] = useState(false);
  const [modal, setModal] = useState<'service' | 'resource' | null>(null);
  const [editing, setEditing] = useState<CatalogService>();
  const [inviteId, setInviteId] = useState('');
  const [search, setSearch] = useState('');
  const [memberToRemove, setMemberToRemove] = useState<Member>();
  const [role, setRole] = useState<StudioInvitation['role']>('photographer');
  const [resourceName, setResourceName] = useState('');
  const [resourceType, setResourceType] = useState('room');
  const team = useApi<Member[]>(`/v1/studios/${studio.id}/team`);
  const managerCount = team.data?.filter((member) => member.role === 'manager').length ?? 0;
  const selfMember = team.data?.find((member) => member.userId === session?.user.id);
  const isLastManager = (member: Member) => member.role === 'manager' && managerCount <= 1;
  const resources = useApi<Resource[]>(`/v1/studios/${studio.id}/resources`);
  const services = useApi<CatalogService[]>('/v1/me/services');
  const invitationSearch = `/v1/studios/${studio.id}/invitable-members`;
  const dashboard = useApi<{
    stats: { bookings: number; completed: number; completedValue: string };
  }>(`/v1/studios/${studio.id}/dashboard`);
  const invite = useTask(async () => {
    await post(`/v1/studios/${studio.id}/invitations`, { userId: inviteId, role });
    setInviteId('');
    setSearch('');
    await client.invalidateQueries({
      queryKey: ['account-suggestions', session?.user.id, `${invitationSearch}/${role}`],
    });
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
            <StudioUsername studio={studio} />
            <Link className="button-link" to={`/portfolio/new?studio=${studio.id}`}>
              {t.portfolio.new}
            </Link>
          </div>
          <QueryState query={dashboard} />
          {dashboard.isSuccess && (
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
          )}
          <BookingCalendar studioId={studio.id} />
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
                <div className="row member-row-actions">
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
            <h2>{t.studio.manageMembers}</h2>
            <Form
              onSubmit={() => {
                if (inviteId && !invite.isPending) invite.mutate();
              }}
            >
              <fieldset className="studio-invite-fields" disabled={invite.isPending}>
                <Select
                  label={t.studio.inviteRole}
                  value={role}
                  onChange={(next) => {
                    setRole(next as StudioInvitation['role']);
                    setInviteId('');
                    setSearch('');
                    invite.reset();
                  }}
                >
                  <option value="photographer">{t.studio.member}</option>
                  <option value="manager">{t.studio.manager}</option>
                </Select>
                <AccountLookup
                  label={t.studio.findAccount}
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
                  scope={`${invitationSearch}/${role}`}
                  search={(term, signal) => {
                    const email = lookupEmailSchema.safeParse(term);
                    if (!email.success && term.length > 100) return Promise.resolve([]);
                    return api<{ id: string; displayName: string; userName: string }[]>(
                      email.success
                        ? invitationSearch
                        : `${invitationSearch}?${new URLSearchParams({ term, role })}`,
                      email.success
                        ? {
                            signal,
                            method: 'POST',
                            body: JSON.stringify({ email: email.data, role }),
                          }
                        : { signal },
                    );
                  }}
                  emptyMessage={t.studio.noInvitableAccounts}
                  selected={Boolean(inviteId)}
                  disabled={invite.isPending}
                />
              </fieldset>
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
          <QueryState query={resources} empty={resources.data?.length === 0} />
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
        {r.isActive ? t.workspaceUi.pauseResource : t.workspaceUi.activateResource}
      </Action>
      <Feedback error={task.error} />
    </>
  );
}
