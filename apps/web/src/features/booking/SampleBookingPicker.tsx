import { createPortal } from 'react-dom';
import { PhotoViewer } from '../../components/PhotoViewer';
import { BackControl } from '../../components/BackControl';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Action, Feedback, Modal, QueryState, Select } from '../../components/ui';
import { UserAvatar } from '../../components/UserAvatar';
import { dateTime, post } from '../../lib/api';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Workspace } from '../../lib/types';
import { SHOOT_TIME_ZONE } from './booking-schedule';
import { matchesWorkspace, useBookingWorkspace } from './use-booking-workspace';
import './sample-bookings.css';

function useSampleListPath() {
  const { studioId } = useParams();
  return '/v1/me/portfolio-bookings' + (studioId ? '?studioId=' + studioId : '');
}
const statuses = ['pending', 'approved', 'declined', 'copied'] as const;
type SampleBooking = {
  id: string;
  projectId?: string | null;
  projectTitle?: string | null;
  serviceName: string;
  clientName: string;
  clientUserName: string;
  clientAvatarPath: string | null;
  scheduledStart: string;
  photoCount: number;
  requests: {
    deliveryId: string;
    status: (typeof statuses)[number];
    requestedAt: string;
    updatedAt: string;
  }[];
};
const formatTime = (instant: string) => dateTime(instant, undefined, SHOOT_TIME_ZONE);
const countLabel = (label: string, count: number) => label.replace('{count}', String(count));

// Completed deliveries are immutable. Keep the loaded original across signed URL renewals.
export function SamplePhoto({ file }: { file: Workspace['deliveries'][number] }) {
  const [url, setUrl] = useState(file.url);
  const [preview, setPreview] = useState(false);
  const t = useStrings();
  return (
    <>
      <button
        type="button"
        className="sample-photo-preview"
        aria-label={t.site.fullscreen}
        onClick={() => setPreview(true)}
      >
        <img loading="lazy" src={url} alt={t.profileUi.photo} onError={() => setUrl(file.url)} />
      </button>
      {preview &&
        createPortal(
          <PhotoViewer
            photos={[{ url: file.url, caption: '' }]}
            index={0}
            onChange={() => {}}
            onClose={() => setPreview(false)}
            zoomable
          />,
          document.body,
        )}
    </>
  );
}

export function sampleImages(workspace: Workspace) {
  return workspace.deliveries.filter(
    (file) =>
      !file.driveUrl &&
      file.url &&
      ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimeType ?? ''),
  );
}

function ShootSummary({ shoot }: { shoot: SampleBooking }) {
  const { permissions: p } = useStrings();
  return (
    <div className="sample-summary">
      <UserAvatar name={shoot.clientName} avatarPath={shoot.clientAvatarPath} />
      <div>
        <h3>{shoot.projectTitle || p.unlinked}</h3>
        <span>{shoot.clientName}</span> <span className="muted">@{shoot.clientUserName}</span>
        <div>
          {shoot.serviceName} ·{' '}
          <time dateTime={shoot.scheduledStart}>{formatTime(shoot.scheduledStart)}</time>
        </div>
      </div>
    </div>
  );
}

type Filters = { project: string; status: string; create: boolean };
function ShootList({
  onPick,
  filters,
  change,
}: {
  onPick: (id: string, create: boolean) => void;
  filters: Filters;
  change: (value: Filters) => void;
}) {
  const { permissions: p, workspaceUi: ui } = useStrings();
  const listPath = useSampleListPath();
  const bookings = useApi<SampleBooking[]>(listPath, true, 30000);
  const { project, status, create } = filters;
  const projects = new Map((bookings.data ?? []).map((b) => [b.projectId ?? b.id, b]));
  const scoped = bookings.data?.filter((b) => !project || (b.projectId ?? b.id) === project);
  const candidates = scoped?.filter((b) =>
    create ? b.requests.length < b.photoCount : b.requests.length > 0,
  );
  const matches = candidates?.filter(
    (b) => create || !status || b.requests.some((r) => r.status === status),
  );
  return (
    <>
      <div className="row wrap" role="group" aria-label={ui.sampleTitle}>
        <Action secondary={create} onClick={() => change({ ...filters, create: false })}>
          {p.history}
        </Action>
        <Action secondary={!create} onClick={() => change({ ...filters, create: true })}>
          {p.new}
        </Action>
      </div>
      <p className="muted">{create ? ui.sampleEligibility : ui.sampleHint}</p>
      <div className="sample-filters">
        <Select
          label={p.search}
          searchPlaceholder={p.find}
          emptySearchText={p.noMatch}
          value={project}
          onChange={(project) => change({ ...filters, project })}
        >
          <option value="">{p.allProjects}</option>
          {Array.from(projects, ([key, b]) => (
            <option key={key} value={key}>
              {(b.projectTitle || p.unlinked) + ' · ' + b.clientName}
            </option>
          ))}
        </Select>
        {!create && (
          <Select
            label={p.status}
            value={status}
            onChange={(status) => change({ ...filters, status })}
          >
            <option value="">{p.all}</option>
            {statuses.map((key) => (
              <option key={key} value={key}>
                {p[key]}
              </option>
            ))}
          </Select>
        )}
      </div>
      {!create && (
        <small role="status" className="muted">
          {p.help[status as keyof typeof p.help] ?? p.help.all}
        </small>
      )}
      <QueryState
        query={bookings}
        empty={!matches?.length}
        emptyMessage={
          !scoped?.some((b) => b.photoCount)
            ? project
              ? p.noPhotos
              : ui.sampleEmpty
            : candidates?.length
              ? p.noMatch
              : !bookings.data?.length
                ? ui.sampleEmpty
                : create
                  ? p.noMore
                  : p.empty
        }
      />
      {!bookings.error &&
        matches?.map((b) => (
          <article className="sample-shoot" key={b.id}>
            <div>
              <ShootSummary shoot={b} />
              <div className="sample-counts">
                <span>{countLabel(p.total, b.photoCount)}</span>
                {create && (
                  <strong>{countLabel(p.available, b.photoCount - b.requests.length)}</strong>
                )}
                {!b.requests.length && <span>{p.untouched}</span>}
                {statuses.map((key) => {
                  const count = b.requests.filter((r) => r.status === key).length;
                  return count ? (
                    <span className="status" key={key}>
                      {p[key]} · {count}
                    </span>
                  ) : null;
                })}
              </div>
              {b.requests[0] && (
                <small className="muted">
                  {p.updated} · {formatTime(b.requests[0].updatedAt)}
                </small>
              )}
            </div>
            <Action secondary onClick={() => onPick(b.id, create)}>
              {create ? p.select : p.details}
            </Action>
          </article>
        ))}
    </>
  );
}

export function SampleBookingPicker({
  bookingId,
  hideTrigger,
}: {
  bookingId?: string;
  hideTrigger?: boolean;
}) {
  const { workspaceUi: ui } = useStrings();
  const [open, setOpen] = useState(false);
  return (
    <>
      {!hideTrigger && (
        <Action secondary onClick={() => setOpen(true)}>
          {bookingId ? ui.sampleRequest : ui.sampleTitle}
        </Action>
      )}
      {open && <SampleDialog key={bookingId} bookingId={bookingId} close={() => setOpen(false)} />}
    </>
  );
}

type Stage = 'list' | 'select' | 'review' | 'history';
function SampleDialog({ bookingId, close }: { bookingId?: string; close: () => void }) {
  const { permissions: p, workspaceUi: ui, back, cancel, errors } = useStrings();
  const [filters, setFilters] = useState<Filters>({ project: '', status: '', create: false });
  const [stage, setStage] = useState<Stage>(bookingId ? 'select' : 'list');
  const [id, setId] = useState(bookingId);
  const [selected, setSelected] = useState<string[]>([]);
  const [sent, setSent] = useState<string[]>([]);
  const client = useQueryClient();
  const listPath = useSampleListPath();
  const { studioId } = useParams();
  const summary = useApi<SampleBooking[]>(listPath, Boolean(id), 30000);
  const shoot = summary.error ? undefined : summary.data?.find((b) => b.id === id);
  const workspace = useBookingWorkspace(id, false, 240000);
  const w = workspace.data;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [stage]);
  const submit = useTask(async (ids: string[]) => {
    try {
      for (const file of ids) {
        await post('/v1/bookings/' + id + '/deliveries/' + file + '/portfolio', {
          action: 'request',
          studioId: w?.portfolioSamples?.studioId ?? studioId,
        });
        setSent((prev) => [...prev, file]);
      }
      setStage('history');
    } finally {
      await client.invalidateQueries({
        predicate: (q) =>
          q.queryKey[2] === listPath || (id !== undefined && matchesWorkspace(q.queryKey[2], id)),
      });
    }
  });
  const samples = w?.portfolioSamples;
  const allowed =
    !workspace.error &&
    w?.booking.id === id &&
    w?.booking.status === 'completed' &&
    w.isProvider &&
    !w.isClient &&
    samples?.photographerId;
  const states = new Map(
    samples?.requests
      .filter((r) => r.photographerId === samples.photographerId)
      .map((r) => [r.deliveryId, r.status]),
  );
  const photos = allowed && w ? sampleImages(w) : [];
  const remaining = photos.filter(
    (f) => selected.includes(f.id) && !states.has(f.id) && !sent.includes(f.id),
  );
  const visible =
    stage === 'review'
      ? remaining
      : stage === 'history'
        ? photos.filter((f) => states.has(f.id))
        : photos;
  const busy = submit.isPending;
  const goBack = () => {
    submit.reset();
    if (stage === 'review') setStage('select');
    else if (bookingId) close();
    else {
      setStage('list');
      setId(undefined);
      setSelected([]);
      setSent([]);
    }
  };
  return (
    <Modal title={ui.sampleTitle} onClose={close} closeDisabled={busy}>
      <div className="sample-manager">
        {stage === 'list' ? (
          <ShootList
            filters={filters}
            change={setFilters}
            onPick={(next, create) => {
              setId(next);
              setStage(create ? 'select' : 'history');
            }}
          />
        ) : (
          <>
            <div className="row between wrap">
              <h3 tabIndex={-1} ref={heading}>
                {p[stage]}
              </h3>
              {bookingId && stage !== 'review' ? (
                <Action secondary disabled={busy} onClick={goBack}>
                  {cancel}
                </Action>
              ) : (
                <BackControl disabled={busy} onClick={goBack} label={back} />
              )}
            </div>
            {shoot && allowed && <ShootSummary shoot={shoot} />}
            {summary.error && allowed && <QueryState query={summary} />}
            <QueryState query={workspace} />
            {w && !workspace.error && !allowed && <p role="alert">{errors.not_found}</p>}
            <Feedback error={submit.error} success={submit.isSuccess ? p.sent : null} />
            {allowed && (
              <>
                {stage === 'review' && <p>{p.scope}</p>}
                {stage === 'select' && <p className="muted">{ui.sampleHint}</p>}
                <div className="sample-grid">
                  {visible.map((f) => {
                    const status = states.get(f.id);
                    const history = shoot?.requests.find((r) => r.deliveryId === f.id);
                    const selectable = stage === 'select' && !status && !sent.includes(f.id);
                    return (
                      <article key={f.id}>
                        <SamplePhoto file={f} />
                        {selectable ? (
                          <label>
                            <input
                              type="checkbox"
                              checked={selected.includes(f.id)}
                              onChange={(e) =>
                                setSelected(
                                  e.target.checked
                                    ? [...selected, f.id]
                                    : selected.filter((key) => key !== f.id),
                                )
                              }
                            />
                            {f.fileName}
                          </label>
                        ) : (
                          <strong>{f.fileName}</strong>
                        )}
                        {status && <span>{p[status]}</span>}
                        {history && (
                          <small className="muted">
                            {p.requested} · {formatTime(history.requestedAt)}
                          </small>
                        )}
                        {history && history.status !== 'pending' && (
                          <small className="muted">
                            {p.updated} · {formatTime(history.updatedAt)}
                          </small>
                        )}
                      </article>
                    );
                  })}
                </div>
                {stage === 'history' ? (
                  !bookingId && (
                    <Link className="text-button" to={'/bookings/' + id + '?tab=delivery'}>
                      {p.delivery}
                    </Link>
                  )
                ) : (
                  <div className="sample-footer">
                    <span role="status">
                      {countLabel(p.selection, remaining.length)}
                      {sent.length ? ' · ' + countLabel(p.progress, sent.length) : ''}
                    </span>
                    {stage === 'select' ? (
                      <Action disabled={!remaining.length} onClick={() => setStage('review')}>
                        {p.review}
                      </Action>
                    ) : (
                      <Action
                        pending={busy}
                        disabled={!remaining.length}
                        onClick={() => submit.mutate(remaining.map((f) => f.id))}
                      >
                        {p.send}
                      </Action>
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
