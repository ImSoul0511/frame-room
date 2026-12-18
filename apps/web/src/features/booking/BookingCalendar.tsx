import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Booking } from '@frameroom/shared';
import { useAuth } from '../../lib/auth';
import { isOptimisticId } from '../../lib/optimistic-cache';
import { useApi, useTask } from '../../lib/hooks';
import { useLanguage, useStrings } from '../../lib/i18n';
import { api } from '../../lib/api';
import { Action, Feedback, QueryState } from '../../components/ui';
import { UnavailableTimeForm } from './UnavailableTimeForm';
import { BookingTimeRange } from './BookingTimeRange';
import { overlapsShootDay, shootDateKey, shootDaySegment } from './booking-schedule';
import { bookingStatusLabel } from './booking-status';

type Block = {
  id: string;
  label: string;
  resourceName?: string;
  bookingId: string | null;
  startsAt: string;
  endsAt: string;
};
type CalendarBooking = Pick<
  Booking,
  | 'id'
  | 'status'
  | 'proofingStage'
  | 'serviceName'
  | 'clientName'
  | 'scheduledStart'
  | 'scheduledEnd'
  | 'studioName'
> & { clientId?: Booking['clientId'] };
type CalendarProps =
  | { bookings: CalendarBooking[]; studioId?: never; readOnly?: never }
  | { studioId: string; bookings?: never; readOnly?: boolean };
const dateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const shootToday = () => new Date(`${shootDateKey(new Date())}T00:00:00`);
export function BookingCalendar({ bookings, studioId, readOnly = false }: CalendarProps) {
  const t = useStrings();
  const { language } = useLanguage();
  const { profile, session } = useAuth();
  const personal = profile?.roles.includes('photographer') ?? false;
  const manager = profile?.roles.includes('studio_manager') ?? false;
  const canBlockTime = !readOnly && Boolean(studioId || personal || manager);
  const prefix = studioId ? `/studio/${studioId}` : '';
  const remove = useTask((id: string) => api(`/v1/me/schedule/blocks/${id}`, { method: 'DELETE' }));
  const [creatingBlock, setCreatingBlock] = useState(false);
  const [month, setMonth] = useState(
    () => new Date(shootToday().getFullYear(), shootToday().getMonth(), 1),
  );
  const [selected, setSelected] = useState<string | null>(null);
  const monthStart = (date: Date) => new Date(`${dateKey(date)}T00:00:00+07:00`).toISOString();
  const range = new URLSearchParams({
    from: monthStart(month),
    to: monthStart(new Date(month.getFullYear(), month.getMonth() + 1, 1)),
  });
  const personalBlocks = useApi<Block[]>('/v1/me/schedule', !studioId && canBlockTime, 30000);
  const studioSchedule = useApi<{ bookings: CalendarBooking[]; blocks: Block[] }>(
    `/v1/studios/${studioId}/schedule?${range}`,
    Boolean(studioId),
    30000,
  );
  const today = shootDateKey(new Date());
  const offset = (new Date(month.getFullYear(), month.getMonth(), 1).getDay() + 6) % 7;
  const total = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((offset + total) / 7);
  const available = bookings ?? studioSchedule.data?.bookings ?? [];
  const blocks = studioId ? studioSchedule.data?.blocks : personalBlocks.data;
  const busy = studioId ? (blocks ?? []) : (blocks?.filter((block) => !block.bookingId) ?? []);
  const scheduleReady = studioId
    ? studioSchedule.isSuccess
    : !canBlockTime || personalBlocks.isSuccess;
  const intervals = [
    ...available.map((booking) => ({
      startsAt: booking.scheduledStart,
      endsAt: booking.scheduledEnd,
      label: booking.serviceName,
      booking,
      block: null,
    })),
    ...busy.map((block) => ({
      startsAt: block.startsAt,
      endsAt: block.endsAt,
      label: [block.resourceName, block.label].filter(Boolean).join(' · ') || t.design.busy,
      booking: null,
      block,
    })),
  ];
  const events = selected
    ? intervals
        .filter(({ startsAt, endsAt }) => overlapsShootDay(startsAt, endsAt, selected))
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    : [];
  const changeMonth = (delta: number) => {
    setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));
    setSelected(null);
  };
  const locale = language === 'vi' ? 'vi-VN' : 'en-GB';
  return (
    <section className="calendar-panel" aria-labelledby="calendar-title">
      <header className="calendar-heading">
        <div>
          <p className="eyebrow">
            {readOnly ? t.studio.assignedShoots : studioId ? t.studio.upcoming : t.design.calendar}
          </p>
          <h2 id="calendar-title">
            {new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(month)}
          </h2>
        </div>
        <div className="row">
          <button
            className="text-button"
            onClick={() => {
              const now = shootToday();
              setMonth(new Date(now.getFullYear(), now.getMonth(), 1));
              setSelected(null);
            }}
          >
            {t.design.today}
          </button>
          <button
            className="calendar-step"
            aria-label={t.design.previousMonth}
            onClick={() => changeMonth(-1)}
          >
            <svg
              viewBox="0 0 20 20"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path d="m12 4-6 6 6 6" />
            </svg>
          </button>
          <button
            className="calendar-step"
            aria-label={t.design.nextMonth}
            onClick={() => changeMonth(1)}
          >
            <svg
              viewBox="0 0 20 20"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path d="m8 4 6 6-6 6" />
            </svg>
          </button>
        </div>
      </header>
      {studioId ? <QueryState query={studioSchedule} /> : null}
      <div className="calendar-layout">
        <table className="month-calendar">
          <caption className="sr-only">{t.design.calendarDescription}</caption>
          <thead>
            <tr>
              {Array.from({ length: 7 }, (_, index) => (
                <th scope="col" key={index}>
                  {new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(
                    new Date(2024, 0, 1 + index),
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: weeks }, (_, week) => (
              <tr key={week}>
                {Array.from({ length: 7 }, (_, weekday) => {
                  const number = week * 7 + weekday - offset + 1;
                  if (number < 1 || number > total) return <td key={weekday} />;
                  const date = new Date(month.getFullYear(), month.getMonth(), number);
                  const key = dateKey(date);
                  const occupied = intervals.some(({ startsAt, endsAt }) =>
                    overlapsShootDay(startsAt, endsAt, key),
                  );
                  return (
                    <td key={weekday}>
                      <button
                        className={`calendar-day${occupied ? ' is-occupied' : ''}`}
                        aria-pressed={selected === key}
                        aria-current={key === today ? 'date' : undefined}
                        aria-label={`${new Intl.DateTimeFormat(locale, { dateStyle: 'full' }).format(date)}${occupied ? `, ${t.workspaceUi.occupiedTime}` : ''}`}
                        onClick={() => setSelected(selected === key ? null : key)}
                      >
                        {number}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <aside
          className={selected ? 'calendar-agenda' : 'calendar-agenda-placeholder'}
          aria-live="polite"
        >
          {selected ? (
            <>
              <h3>
                {new Intl.DateTimeFormat(locale, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                }).format(new Date(`${selected}T00:00:00`))}
              </h3>
              <div className="agenda-timeline" aria-hidden="true">
                {events.map(({ booking, block, startsAt, endsAt, label }) => {
                  const style = shootDaySegment(startsAt, endsAt, selected);
                  return style ? (
                    <span
                      className="agenda-timeline-range"
                      key={booking?.id ?? block?.id}
                      style={style}
                      title={label}
                    />
                  ) : null;
                })}
              </div>
              <div className="agenda-timeline-hours" aria-hidden="true">
                {['00:00', '06:00', '12:00', '18:00', '24:00'].map((hour) => (
                  <span key={hour}>{hour}</span>
                ))}
              </div>
              {canBlockTime && !studioId ? <QueryState query={personalBlocks} /> : null}
              <Feedback error={remove.error} />
              {!events.length && scheduleReady ? (
                <p className="muted">{t.design.noEvents}</p>
              ) : null}
              {events.map(({ booking, block, label }) =>
                booking ? (
                  <div className="agenda-event agenda-shoot" key={booking.id}>
                    <Link
                      className="agenda-details"
                      to={`${prefix}/bookings/${booking.id}`}
                      aria-disabled={isOptimisticId(booking.id)}
                      tabIndex={isOptimisticId(booking.id) ? -1 : undefined}
                    >
                      <strong>{label}</strong>
                      <span>
                        {bookingStatusLabel(t, booking, booking.clientId === session?.user.id)}
                      </span>
                      {!studioId && <span>{booking.studioName ?? t.messaging.personal}</span>}
                      <span>
                        {booking.clientName ? `${t.client}: ${booking.clientName}` : t.client}
                      </span>
                      <BookingTimeRange start={booking.scheduledStart} end={booking.scheduledEnd} />
                    </Link>
                    {!readOnly &&
                    booking.clientId === session?.user.id &&
                    booking.status === 'confirmed' &&
                    selected >= today &&
                    !isOptimisticId(booking.id) ? (
                      <Link
                        className="text-button"
                        to={`${prefix}/bookings/${booking.id}?change-time=1`}
                      >
                        {t.workspaceUi.proposeShootTime}
                      </Link>
                    ) : null}
                  </div>
                ) : block ? (
                  <div className="agenda-event busy-event" key={block.id}>
                    <strong>{label}</strong>
                    <BookingTimeRange start={block.startsAt} end={block.endsAt} />
                    {!block.bookingId && !readOnly ? (
                      <Action
                        secondary
                        disabled={remove.isPending || isOptimisticId(block.id)}
                        pending={remove.isPending && remove.variables === block.id}
                        onClick={() => remove.mutate(block.id)}
                      >
                        {t.delete}
                      </Action>
                    ) : null}
                  </div>
                ) : null,
              )}
              {canBlockTime ? (
                <Action secondary onClick={() => setCreatingBlock(true)}>
                  {t.studio.newBlock}
                </Action>
              ) : null}
            </>
          ) : (
            <p>
              {readOnly && scheduleReady && !available.length
                ? t.studio.noAssignedShoots
                : t.design.chooseDate}
            </p>
          )}
        </aside>
      </div>
      <div className="calendar-legend">
        <span>
          <i />
          {t.workspaceUi.occupiedTime}
        </span>
        <span>GMT+7</span>
      </div>
      {creatingBlock && selected ? (
        <UnavailableTimeForm
          date={selected}
          personal={personal}
          manager={manager}
          fixedStudioId={studioId}
          onClose={() => setCreatingBlock(false)}
        />
      ) : null}
    </section>
  );
}
