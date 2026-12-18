import './booking-request.css';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { useAuth } from '../../lib/auth';
import { readTabDraft, writeTabDraft } from '../../lib/tab-draft';
import {
  bookingDeliveryDeadlines,
  bookingDurationMinutes,
  initialBookingInputSchema,
  maxBookingDurationMinutes,
  type Booking,
  type PrivateQuote,
  type CreativeProject,
  type Service,
} from '@frameroom/shared';
import { useApi, useTask } from '../../lib/hooks';
import { post, currency, dateTime, upload, RequestError } from '../../lib/api';
import { InlineImage } from '../../components/InlineImage';
import {
  Action,
  Area,
  DateField,
  Feedback,
  Field,
  FilePicker,
  Form,
  Modal,
  NumberField,
  Select,
} from '../../components/ui';
import { useLanguage, useStrings } from '../../lib/i18n';
import { SHOOT_TIME_ZONE } from './booking-schedule';
import { shootLocalDateTime, shootTime } from './booking-time';

const bookingDraft = z.object({
  projectId: z.string(),
  start: z.string(),
  quantity: z.number(),
  note: z.string(),
  name: z.string(),
  idea: z.string(),
  people: z.number(),
  referencePaths: z.array(z.string()),
  addOns: z.array(z.string()),
});

export function BookingForm({
  providerName,
  providerId,
  providerType,
  service,
  project,
  quote,
  initialStart,
  inquiry,
  onBooked,
  onPendingChange,
}: {
  providerName?: string;
  providerId?: string;
  providerType?: 'photographer' | 'studio';
  service: Pick<
    Service,
    | 'name'
    | 'description'
    | 'genre'
    | 'photoCount'
    | 'retouchedCount'
    | 'revisionLimit'
    | 'price'
    | 'billingUnit'
    | 'durationMinutes'
    | 'deliveryDays'
    | 'highlightsDays'
    | 'previewDays'
    | 'selectionDays'
  > & { id?: string };
  project?: CreativeProject;
  quote?: PrivateQuote;
  initialStart?: string;
  inquiry?: { start: string; end: string; genre?: string | null };
  onBooked?: (booking: Booking) => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  const t = useStrings();
  const { language } = useLanguage();

  const { session } = useAuth();
  const draftKey = JSON.stringify([
    'booking',
    session?.user.id,
    quote?.id ?? service.id,
    project?.id,
    initialStart,
  ]);
  const [saveFailed, setSaveFailed] = useState(false);
  const [draft] = useState(() => readTabDraft(draftKey, bookingDraft));
  const perProject = useRef(
    new Map<
      string,
      { name: string; idea: string; note: string; people: number; referencePaths: string[] }
    >(),
  );
  const [projectId, setProject] = useState(draft?.projectId ?? project?.id ?? '');
  const [start, setStart] = useState(draft?.start ?? initialStart ?? '');
  const [quantity, setQuantity] = useState(quote?.terms.quantity ?? draft?.quantity ?? 1);
  const duration = bookingDurationMinutes(service, quantity);
  const durationLabel =
    Number.isFinite(duration) && duration > 0
      ? [
          Math.floor(duration / 60)
            ? new Intl.NumberFormat(language === 'vi' ? 'vi-VN' : 'en-GB', {
                style: 'unit',
                unit: 'hour',
                unitDisplay: 'long',
              }).format(Math.floor(duration / 60))
            : null,
          duration % 60
            ? new Intl.NumberFormat(language === 'vi' ? 'vi-VN' : 'en-GB', {
                style: 'unit',
                unit: 'minute',
                unitDisplay: 'long',
              }).format(duration % 60)
            : null,
        ]
          .filter(Boolean)
          .join(' ')
      : '';
  const startsAt = shootTime(start);
  const endsAt = duration > 0 ? startsAt + duration * 60000 : NaN;
  const end = shootLocalDateTime(endsAt);
  const [note, setNote] = useState(draft?.note ?? '');
  const [name, setName] = useState(draft?.name ?? project?.title ?? '');
  const [idea, setIdea] = useState(draft?.idea ?? project?.brief?.concept ?? project?.idea ?? '');
  const [scope, setScope] = useState({
    genre: service.genre,
    people: draft?.people ?? 1,
    photoCount: service.photoCount,
    retouchedCount: service.retouchedCount,
    revisionLimit: service.revisionLimit ?? 2,
    budget: service.price,
    referencePaths: draft?.referencePaths ?? project?.referencePaths ?? [],
  });
  const [addOns, setAddOns] = useState<string[]>(draft?.addOns ?? []);
  useEffect(() => {
    const ok = writeTabDraft(draftKey, {
      projectId,
      start,
      quantity,
      note,
      name,
      idea,
      people: scope.people,
      referencePaths: scope.referencePaths,
      addOns,
    });
    queueMicrotask(() => setSaveFailed(!ok));
  }, [draftKey, projectId, start, quantity, note, name, idea, scope, addOns]);
  const [submittedAt, setSubmittedAt] = useState(0);
  const [invalidFields, setInvalidFields] = useState<string[]>([]);
  const errorSummary = useRef<HTMLDivElement>(null);
  const submissionKey = `${draftKey}:submission`;
  const lastSubmission = useRef<{ key: string; content: string } | undefined>(undefined);
  const nav = useNavigate();
  const projects = useApi<CreativeProject[]>(
    '/v1/creative-projects',
    true,
    projectId ? 30_000 : undefined,
  );
  const [confirmation, setConfirmation] = useState<z.output<typeof initialBookingInputSchema>>();
  const hasOtherConfirmed = (p: CreativeProject) =>
    providerType === 'photographer' &&
    (p.projectBookings ?? []).some(
      (b) =>
        b.status === 'confirmed' &&
        (b.providerType !== 'photographer' || b.providerId !== providerId),
    );
  const options = (projects.data ?? []).filter(
    (p) => !p.studioId && p.ownerId === session?.user.id && !hasOtherConfirmed(p),
  );
  if (
    project &&
    !options.some((p) => p.id === project.id) &&
    project.ownerId === session?.user.id &&
    !project.studioId &&
    !hasOtherConfirmed(project)
  )
    options.push(project);
  const chosen = options.find((p) => p.id === projectId);
  const locked = Boolean(chosen?.rosterLockedAt);
  const existing = chosen?.projectBookings?.find(
    (b) =>
      b.providerId === providerId &&
      b.providerType === providerType &&
      b.status !== 'cancelled' &&
      b.status !== 'rejected',
  );
  const blocked =
    chosen?.pendingPhotographers && !locked
      ? t.errors.roster_pending
      : existing
        ? t.errors.provider_already_booked
        : locked &&
            !chosen?.roster?.some(
              (person) =>
                person.providerId === providerId &&
                person.providerType === providerType &&
                person.available,
            )
          ? t.errors.roster_ineligible
          : undefined;
  const unavailable = Boolean(projectId && !chosen);

  const extras = useApi<{ id: string; name: string; price: number }[]>(
    `/v1/services/${service.id}/add-ons`,
    Boolean(service.id && !quote),
  );
  const missingExtras = addOns.filter((id) => !extras.data?.some((e) => e.id === id));
  const checkingExtras = Boolean(service.id && !quote && !extras.isSuccess);
  const invalidExtras = checkingExtras || missingExtras.length > 0;
  const [acceptedMismatch, setAcceptedMismatch] = useState('');
  const slotChoice = JSON.stringify([
    service.id,
    startsAt,
    endsAt,
    service.genre,
    inquiry?.start,
    inquiry?.end,
    inquiry?.genre,
  ]);
  const mismatched = Boolean(
    inquiry &&
    (Date.parse(inquiry.start) !== startsAt ||
      Date.parse(inquiry.end) !== endsAt ||
      (inquiry.genre && inquiry.genre !== service.genre)),
  );
  const total =
    service.price * quantity +
    (extras.data ?? [])
      .filter((extra) => addOns.includes(extra.id))
      .reduce((sum, extra) => sum + extra.price, 0);
  const hasAttendance = ['event', 'yearbook', 'wedding', 'family'].includes(service.genre);
  const deadlines = bookingDeliveryDeadlines(endsAt, service);
  const deliverySchedule = [
    { label: t.workspaceUi.previewDue, days: service.previewDays, at: deadlines.previewDueAt },
    {
      label: t.workspaceUi.selectionDue,
      days: service.selectionDays,
      at: deadlines.selectionDueAt,
    },
    {
      label: t.workspaceUi.highlightsDue,
      days: service.highlightsDays,
      at: deadlines.highlightsDueAt,
    },
    { label: t.workspaceUi.deliveryDue, days: service.deliveryDays, at: deadlines.deliveryDueAt },
  ];
  const referenceController = useRef<AbortController | null>(null);
  useEffect(() => () => referenceController.current?.abort(), []);
  const reference = useTask(async (file: File) => {
    const controller = new AbortController();
    referenceController.current = controller;
    try {
      const result = await upload(file, 'brief-references', undefined, undefined, {
        signal: controller.signal,
      });
      controller.signal.throwIfAborted();
      setScope((current) => ({
        ...current,
        referencePaths: [...current.referencePaths, result.storagePath],
      }));
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      if (referenceController.current === controller) referenceController.current = null;
    }
  });
  const set = <Key extends keyof typeof scope>(key: Key, value: (typeof scope)[Key]) =>
    setScope((current) => ({ ...current, [key]: value }));
  useEffect(() => {
    if (invalidFields.length) errorSummary.current?.focus();
  }, [invalidFields]);
  const task = useTask(async (input: z.output<typeof initialBookingInputSchema>) => {
    try {
      if (Date.parse(input.scheduledStart) <= Date.now())
        throw new RequestError(422, 'invalid_interval');
      const content = JSON.stringify(input);
      const previous =
        lastSubmission.current ??
        readTabDraft(submissionKey, z.object({ key: z.string().uuid(), content: z.string() }));
      const requestKey = previous?.content === content ? previous.key : crypto.randomUUID();
      lastSubmission.current = { key: requestKey, content };
      writeTabDraft(submissionKey, lastSubmission.current);
      const booking = await post<Booking>('/v1/booking-requests', input, requestKey);
      writeTabDraft(draftKey, undefined);
      writeTabDraft(submissionKey, undefined);
      if (onBooked) onBooked(booking);
      else
        nav(
          `/projects/${booking.projectId}?tab=details` + (locked ? '&booking=' + booking.id : ''),
        );
    } finally {
      onPendingChange?.(false);
    }
  });
  const startInvalid = !Number.isFinite(startsAt) || startsAt <= submittedAt;
  const durationInvalid = duration > maxBookingDurationMinutes;
  const send = (input: z.output<typeof initialBookingInputSchema>) => {
    setConfirmation(undefined);
    onPendingChange?.(true);
    task.mutate(input);
  };
  const submit = () => {
    if (blocked || unavailable || confirmation) return;
    if (
      task.isPending ||
      reference.isPending ||
      invalidExtras ||
      (mismatched && slotChoice !== acceptedMismatch)
    )
      return;
    const time = Date.now();
    setSubmittedAt(time);
    const parsed = initialBookingInputSchema.safeParse({
      serviceId: quote ? undefined : service.id,
      quoteId: quote?.id,
      quantity,
      projectId: projectId || undefined,
      scheduledStart: Number.isFinite(startsAt) ? new Date(startsAt).toISOString() : '',
      scheduledEnd: end ? new Date(endsAt).toISOString() : '',
      addOnIds: addOns,
      note,
      brief: {
        title: name,
        concept: idea,
        shotList: [],
        lighting: [],
        checklist: [],
        milestones: [],
        requirements: {
          ...scope,
          notes: note,
          budget: total,
          photoCount: scope.photoCount * quantity,
          retouchedCount: scope.retouchedCount * quantity,
        },
      },
    });
    const labels: Record<string, string> = {
      scheduledStart: t.booking.start,
      quantity: t.workspaceUi.quantity,
      scheduledEnd: t.booking.end,
      note: t.booking.note,
      'brief.title': t.project.name,
      'brief.concept': t.workspaceUi.concept,
      'brief.requirements.genre': t.workspaceUi.genre,
      'brief.requirements.people': t.workspaceUi.people,
      'brief.requirements.photoCount': t.workspaceUi.photos,
      'brief.requirements.retouchedCount': t.workspaceUi.retouched,
      'brief.requirements.revisionLimit': t.workspaceUi.revisions,
      'brief.requirements.budget': t.workspaceUi.budget,
      'brief.requirements.notes': t.booking.note,
      'brief.requirements.referencePaths': t.project.reference,
    };
    const errors = parsed.success
      ? []
      : parsed.error.issues.map((issue) => {
          const path = issue.path.join('.');
          if (path === 'brief.requirements.retouchedCount' && issue.code === 'custom')
            return t.booking.retouchedExceedsPhotos;
          return (
            labels[path] ?? labels[issue.path.slice(0, -1).join('.')] ?? t.errors.invalid_input
          );
        });
    if (!start) errors.push(t.booking.startRequired);
    else if (!Number.isFinite(startsAt) || startsAt <= time)
      errors.push(t.booking.futureStartRequired);
    if (durationInvalid) errors.push(t.errors.invalid_interval);
    if (errors.length || !parsed.success) {
      setInvalidFields([...new Set(errors)]);
      return;
    }
    setInvalidFields([]);
    if (locked) send(parsed.data);
    else setConfirmation(parsed.data);
  };
  return (
    <>
      <Form onSubmit={submit} noValidate className="booking-request-form">
        <header className="booking-package">
          <div>
            {providerName && <span className="eyebrow">{providerName}</span>}
            <h2>{service.name}</h2>
            {service.description && <p className="muted">{service.description}</p>}
          </div>
          <p>
            {currency(service.price)} / {t.workspaceUi[`unit_${service.billingUnit ?? 'package'}`]}
          </p>
        </header>
        <section className="booking-request-fields">
          <h2>{t.site.projectSection}</h2>
          {saveFailed && <p role="alert">{t.site.draftError}</p>}
          {draft && <small className="muted">{t.site.restored}</small>}
          {invalidFields.length ? (
            <div ref={errorSummary} tabIndex={-1} role="alert" className="notice error">
              {t.errors.invalid_input} {invalidFields.join(', ')}.
            </div>
          ) : null}
          <Select
            label={t.booking.project}
            disabled={reference.isPending || task.isPending}
            value={projectId}
            onChange={(id) => {
              perProject.current.set(projectId, {
                name,
                idea,
                note,
                people: scope.people,
                referencePaths: scope.referencePaths,
              });
              setProject(id);
              const target = projects.data?.find((entry) => entry.id === id);
              const previous = perProject.current.get(id);
              setName(previous?.name ?? target?.title ?? '');
              setIdea(previous?.idea ?? target?.brief?.concept ?? target?.idea ?? '');
              setNote(previous?.note ?? '');
              set('people', previous?.people ?? 1);
              set('referencePaths', previous?.referencePaths ?? target?.referencePaths ?? []);
            }}
          >
            <option value="">{t.project.new}</option>
            {options.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </Select>
          {unavailable && !projects.isPending && !projects.error && (
            <p role="alert">{t.errors.project_owner_required}</p>
          )}
          {locked && (
            <p className="muted">
              {t.project.locked} · {t.project.lockHint}
            </p>
          )}
          {blocked && (
            <p role="alert">
              {blocked}{' '}
              <Link
                to={
                  '/projects/' +
                  projectId +
                  (existing ? '?booking=' + existing.id : '?tab=settings')
                }
              >
                {existing ? t.messaging.viewBooking : t.project.reviewTeam}
              </Link>
            </p>
          )}
          {projects.error && (
            <div className="row wrap">
              <small role="status">{t.booking.projectsUnavailable}</small>
              <Action
                secondary
                onClick={() => void projects.refetch()}
                pending={projects.isFetching}
              >
                {t.retry}
              </Action>
            </div>
          )}
          <Field
            label={t.project.name}
            value={name}
            onChange={setName}
            required
            error={submittedAt && !name.trim() ? t.booking.titleRequired : undefined}
          />
          <Field label={t.workspaceUi.concept} value={idea} onChange={setIdea} />
          <h2>
            {t.site.scheduleSection}
            <small>UTC+7</small>
          </h2>
          {hasAttendance && (
            <NumberField
              label={t.workspaceUi.shootSize}
              value={scope.people}
              min={1}
              onChange={(value) => set('people', value)}
              required
            />
          )}
          <div className="two-col">
            <DateField
              label={t.booking.start}
              value={start}
              onChange={setStart}
              error={
                submittedAt && startInvalid
                  ? start
                    ? t.booking.futureStartRequired
                    : t.booking.startRequired
                  : undefined
              }
            />
            <DateField
              label={durationLabel ? `${t.booking.end} (+${durationLabel})` : t.booking.end}
              value={end}
              error={durationInvalid ? t.errors.invalid_interval : undefined}
            />
          </div>
          {deliverySchedule.map(
            ({ label, days, at }) =>
              days != null && (
                <p key={label}>
                  {label} ·{' '}
                  {at ? (
                    <time dateTime={at}>{dateTime(at, undefined, SHOOT_TIME_ZONE)}</time>
                  ) : (
                    t.serviceUi.daysAfterShoot(days)
                  )}
                </p>
              ),
          )}

          {mismatched && inquiry && (
            <p className="notice" role="alert">
              {t.site.slotMismatch} {dateTime(inquiry.start, undefined, SHOOT_TIME_ZONE)} –{' '}
              {dateTime(inquiry.end, undefined, SHOOT_TIME_ZONE)}
            </p>
          )}
          {mismatched && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={acceptedMismatch === slotChoice}
                required
                onChange={(event) => setAcceptedMismatch(event.target.checked ? slotChoice : '')}
              />
              {t.site.confirmMismatch}
              <span className="required-marker" aria-hidden="true">
                {' '}
                *
              </span>
            </label>
          )}
          {extras.error && (
            <Action secondary onClick={() => void extras.refetch()}>
              {t.retry}
            </Action>
          )}
          {extras.isSuccess && missingExtras.length > 0 && (
            <Action
              secondary
              onClick={() => setAddOns(addOns.filter((id) => !missingExtras.includes(id)))}
            >
              {t.site.removeFile}
            </Action>
          )}
          <h2>{t.site.scopeSection}</h2>
          <FilePicker
            label={t.project.addReference}
            onFile={(file) => reference.mutate(file)}
            disabled={reference.isPending || scope.referencePaths.length >= 12}
          />
          {reference.isError && reference.variables && (
            <div className="row wrap">
              <Action secondary onClick={() => reference.mutate(reference.variables)}>
                {t.retry}
              </Action>
              <Action secondary onClick={() => reference.reset()}>
                {t.site.removeFile}
              </Action>
            </div>
          )}
          {reference.isPending && (
            <div role="status">
              <progress aria-label={t.messaging.imageUploading} />
              <small>{t.messaging.imageUploading}</small>{' '}
              <Action secondary onClick={() => referenceController.current?.abort()}>
                {t.cancel}
              </Action>
            </div>
          )}
          {(scope.referencePaths.length > 0 || reference.isPending) && (
            <div className="reference-images">
              {scope.referencePaths.map((path, index) => (
                <div key={path} className="reference-image-field">
                  <InlineImage
                    source={{ kind: 'reference', value: path }}
                    alt={`${t.project.reference} ${index + 1}`}
                  />
                  <Action
                    secondary
                    onClick={() =>
                      set(
                        'referencePaths',
                        scope.referencePaths.filter((item) => item !== path),
                      )
                    }
                  >
                    {t.delete}
                  </Action>
                </div>
              ))}
              {reference.isPending && reference.variables && (
                <InlineImage
                  source={{ kind: 'local', value: reference.variables }}
                  alt={`${t.project.reference} ${scope.referencePaths.length + 1}`}
                />
              )}
            </div>
          )}
          <Area label={t.workspaceUi.deliveryNote} value={note} onChange={setNote} />
        </section>
        <aside className="booking-request-summary">
          {quote ? (
            <p>
              {t.workspaceUi.quantity} · {quantity}
            </p>
          ) : (
            <NumberField
              label={t.workspaceUi.quantity}
              value={quantity}
              min={1}
              max={1000}
              onChange={setQuantity}
              required
              error={
                submittedAt && (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000)
                  ? t.errors.invalid_input
                  : undefined
              }
            />
          )}
          {extras.data?.map((extra) => (
            <label key={extra.id} className="checkbox-row">
              <input
                type="checkbox"
                checked={addOns.includes(extra.id)}
                onChange={(e) =>
                  setAddOns(
                    e.target.checked ? [...addOns, extra.id] : addOns.filter((v) => v !== extra.id),
                  )
                }
              />
              {extra.name} (+{currency(extra.price)})
            </label>
          ))}
          <p className="booking-request-total" aria-live="polite">
            <strong>
              {t.workspaceUi.estimate} ·{' '}
              {invalidExtras
                ? extras.isLoading
                  ? t.pending
                  : t.site.unavailableExtras
                : currency(total)}
            </strong>
          </p>
          <dl className="booking-request-counts">
            <div>
              <dt>{t.studio.photos}</dt>
              <dd>{scope.photoCount * quantity}</dd>
            </div>
            <div>
              <dt>{t.studio.retouched}</dt>
              <dd>{scope.retouchedCount * quantity}</dd>
            </div>
          </dl>

          <Feedback error={task.error ?? reference.error ?? extras.error} />
          {task.isPending && <small role="status">{t.messaging.sending}</small>}
          <Action
            type="submit"
            pending={task.isPending}
            disabled={
              Boolean(blocked) ||
              unavailable ||
              reference.isPending ||
              invalidExtras ||
              (mismatched && acceptedMismatch !== slotChoice)
            }
          >
            {t.booking.request}
          </Action>
        </aside>
      </Form>
      {confirmation && (
        <Modal
          className="team-lock-dialog"
          title={t.project.lockTitle}
          onClose={() => setConfirmation(undefined)}
        >
          <p>{t.project.lockInfo}</p>
          <p>{t.project.lockDetail}</p>
          {blocked && <p role="alert">{blocked}</p>}
          <div className="team-lock-actions">
            <Action secondary onClick={() => setConfirmation(undefined)}>
              {t.back}
            </Action>
            <Action
              disabled={Boolean(blocked) || unavailable}
              pending={task.isPending}
              onClick={() => send(confirmation)}
            >
              {t.project.lockCreate}
            </Action>
          </div>
        </Modal>
      )}
    </>
  );
}
