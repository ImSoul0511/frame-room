import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { z } from 'zod';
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
  NumberField,
  Select,
} from '../../components/ui';
import { useStrings } from '../../lib/i18n';
import { SHOOT_TIME_ZONE } from './booking-schedule';
import { shootLocalDateTime, shootTime } from './booking-time';

export function BookingForm({
  service,
  project,
  quote,
  initialStart,
  onBooked,
  onPendingChange,
}: {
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
  onBooked?: (booking: Booking) => void;
  onPendingChange?: (pending: boolean) => void;
}) {
  const t = useStrings();

  const [projectId, setProject] = useState(project?.id ?? '');
  const [start, setStart] = useState(initialStart ?? '');
  const [quantity, setQuantity] = useState(quote?.terms.quantity ?? 1);
  const duration = bookingDurationMinutes(service, quantity);
  const startsAt = shootTime(start);
  const endsAt = duration > 0 ? startsAt + duration * 60000 : NaN;
  const end = shootLocalDateTime(endsAt);
  const [note, setNote] = useState('');
  const [name, setName] = useState(project?.title ?? '');
  const [idea, setIdea] = useState(project?.brief?.concept ?? project?.idea ?? '');
  const [scope, setScope] = useState({
    genre: service.genre,
    people: 1,
    photoCount: service.photoCount,
    retouchedCount: service.retouchedCount,
    revisionLimit: service.revisionLimit ?? 2,
    budget: service.price,
    referencePaths: project?.referencePaths ?? [],
  });
  const [addOns, setAddOns] = useState<string[]>([]);
  const [submittedAt, setSubmittedAt] = useState(0);
  const [invalidFields, setInvalidFields] = useState<string[]>([]);
  const errorSummary = useRef<HTMLDivElement>(null);
  const lastSubmission = useRef<{ key: string; content: string } | null>(null);
  const nav = useNavigate();
  const projects = useApi<CreativeProject[]>('/v1/creative-projects');
  const extras = useApi<{ id: string; name: string; price: number }[]>(
    `/v1/services/${service.id}/add-ons`,
    Boolean(service.id && !quote),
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
  const reference = useTask(async (file: File) => {
    const result = await upload(file, 'brief-references');
    setScope((current) => ({
      ...current,
      referencePaths: [...current.referencePaths, result.storagePath],
    }));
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
      if (lastSubmission.current?.content !== content)
        lastSubmission.current = { key: crypto.randomUUID(), content };
      const booking = await post<Booking>(
        '/v1/booking-requests',
        input,
        lastSubmission.current.key,
      );
      if (onBooked) onBooked(booking);
      else nav(`/projects/${booking.projectId}?tab=booking`);
    } finally {
      onPendingChange?.(false);
    }
  });
  const startInvalid = !Number.isFinite(startsAt) || startsAt <= submittedAt;
  const durationInvalid = duration > maxBookingDurationMinutes;
  const submit = () => {
    if (task.isPending || reference.isPending) return;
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
    onPendingChange?.(true);
    task.mutate(parsed.data);
  };
  return (
    <Form onSubmit={submit} noValidate>
      {invalidFields.length ? (
        <div ref={errorSummary} tabIndex={-1} role="alert" className="notice error">
          {t.errors.invalid_input} {invalidFields.join(', ')}.
        </div>
      ) : null}
      <p>
        {service.description} · {currency(service.price)} /{' '}
        {t.workspaceUi[`unit_${service.billingUnit ?? 'package'}`]}
      </p>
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
      <p>
        <strong>
          {t.workspaceUi.estimate} · {currency(total)}
        </strong>
      </p>
      <p>
        {t.studio.photos} · {scope.photoCount * quantity} · {t.studio.retouched} ·{' '}
        {scope.retouchedCount * quantity}
      </p>
      <Select
        label={t.booking.project}
        value={projectId}
        onChange={(id) => {
          setProject(id);
          const project = projects.data?.find((entry) => entry.id === id);
          if (project) {
            setName(project.title);
            setIdea(project.idea);
            set('referencePaths', project.referencePaths);
          }
        }}
      >
        <option value="">{t.project.new}</option>
        {projects.data
          ?.filter((p) => !p.bookingId && !p.studioId)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
      </Select>
      {projects.error && (
        <div className="row wrap">
          <small role="status">{t.booking.projectsUnavailable}</small>
          <Action secondary onClick={() => void projects.refetch()} pending={projects.isFetching}>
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
      <Field
        label={t.workspaceUi.concept}
        value={idea}
        onChange={setIdea}
        required
        error={submittedAt && !idea.trim() ? t.booking.conceptRequired : undefined}
      />
      <div className="two-col">
        {hasAttendance && (
          <NumberField
            label={t.workspaceUi.shootSize}
            value={scope.people}
            min={1}
            onChange={(value) => set('people', value)}
            required
          />
        )}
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
          label={t.booking.end}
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
      <p className="muted">UTC+7</p>
      <FilePicker
        label={t.project.addReference}
        onFile={(file) => reference.mutate(file)}
        disabled={reference.isPending || scope.referencePaths.length >= 12}
      />
      {reference.isPending && <small role="status">{t.messaging.imageUploading}</small>}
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
      <Area label={t.workspaceUi.deliveryNote} value={note} onChange={setNote} />
      <Feedback error={task.error ?? reference.error ?? extras.error} />
      {task.isPending && <small role="status">{t.messaging.sending}</small>}
      <Action type="submit" pending={task.isPending} disabled={reference.isPending}>
        {t.booking.request}
      </Action>
    </Form>
  );
}
