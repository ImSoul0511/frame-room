import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { hasStudioAccess } from '../lib/auth-navigation';
import { profileInputSchema, type CatalogService, type OwnPhotographer } from '@frameroom/shared';
import type { Studio, Resource, ProviderDetail } from '../lib/types';
import { post, patch, currency } from '../lib/api';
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
import { ServiceForm } from '../features/catalog/ProviderForms';
import { ServiceOptions } from '../features/catalog/ServiceOptions';
import { GenreChoices } from '../features/catalog/GenreChoices';
import { ProvinceSelect } from '../features/catalog/ProvinceSelect';
import { StudioWorkspace } from '../features/profiles/StudioWorkspace';

import { StudioSettings } from '../features/profiles/StudioSettings';
import { StudioDashboard } from '../features/profiles/StudioDashboard';
import { StudioTeam } from '../features/profiles/StudioTeam';
import '../features/profiles/studio-operations.css';

export function StudioPage() {
  const { profile } = useAuth();
  return hasStudioAccess(profile?.roles) ? <StudioList /> : <Navigate replace to="/profile" />;
}

function StudioList() {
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
        contactEmail: contactEmail.trim() || null,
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
  const { studioId: id = '' } = useParams();
  const studios = useApi<Studio[]>('/v1/me/studios', true, 30000);
  const studio = studios.data?.find((s) => s.id === id);
  if (!studios.data || studios.error) return <QueryState query={studios} />;
  if (!studio)
    return (
      <p role="alert">
        {t.errors.not_found} <Link to="/studio">{t.studioList}</Link>
      </p>
    );
  return (
    <StudioWorkspace key={studio.id + studio.role} studio={studio}>
      {(tab) => {
        if (tab === 'settings') return <StudioSettings studio={studio} />;
        if (tab === 'dashboard') return <StudioDashboard studio={studio} />;
        if (studio.role !== 'manager')
          return tab === 'services' ? <PublishedPackages studio={studio} /> : null;
        if (tab === 'team') return <StudioTeam studio={studio} />;
        return <StudioManager studio={studio} tab={tab} />;
      }}
    </StudioWorkspace>
  );
}

function PublishedPackages({ studio }: { studio: Studio }) {
  const t = useStrings();
  const detail = useApi<ProviderDetail>(`/v1/studios/${studio.id}`);
  const services = detail.data?.services ?? [];
  return (
    <>
      <QueryState query={detail} empty={detail.isSuccess && !services.length} />
      <div className="owned-service-grid studio-service-grid">
        {services.map((service) => (
          <article key={service.id} className="owned-service-card">
            <h3>{service.name}</h3>
            {service.description && <p>{service.description}</p>}
            <div className="owned-service-details">
              <strong>
                {currency(service.price)} /{' '}
                {t.workspaceUi[`unit_${service.billingUnit ?? 'package'}`]}
              </strong>
              <span>
                {service.durationMinutes} {t.provider.minutes}
              </span>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}

function StudioManager({ studio, tab }: { studio: Studio; tab: string }) {
  const t = useStrings();
  const [modal, setModal] = useState<'service' | 'resource' | null>(null);
  const [editing, setEditing] = useState<CatalogService>();

  const [resourceName, setResourceName] = useState('');
  const [resourceType, setResourceType] = useState('room');

  const resources = useApi<Resource[]>(`/v1/studios/${studio.id}/resources`, tab === 'resources');
  const services = useApi<CatalogService[]>('/v1/me/services', tab === 'services');
  const resource = useTask(async () => {
    await post(`/v1/studios/${studio.id}/resources`, {
      name: resourceName,
      type: resourceType,
      description: '',
    });
    setModal(null);
    setResourceName('');
  });

  return (
    <>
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
                  <span className="owned-service-status">
                    {s.isActive ? t.studio.active : t.studio.inactive}
                  </span>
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
          <div className="service-edit-layout">
            <ServiceForm studioId={studio.id} initial={editing} onDone={() => setModal(null)} />
            {editing && <ServiceOptions service={editing} onRemoved={() => setModal(null)} />}
          </div>
        </Modal>
      ) : modal === 'resource' ? (
        <Modal
          title={t.studio.newResource}
          pending={resource.isPending}
          onClose={() => setModal(null)}
        >
          <Form onSubmit={() => resource.mutate()}>
            <Field
              label={t.studio.resources}
              value={resourceName}
              onChange={setResourceName}
              required
            />
            <Select
              label={t.studio.resources}
              value={resourceType}
              onChange={setResourceType}
              required
            >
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
