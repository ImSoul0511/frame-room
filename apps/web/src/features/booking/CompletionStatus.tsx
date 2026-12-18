import type { BookingCompletion } from '@frameroom/shared';
import { useEffect, useState } from 'react';
import { SHOOT_TIME_ZONE } from './booking-schedule';
import { dateTime } from '../../lib/api';
import { useLanguage, useStrings } from '../../lib/i18n';

export function CompletionStatus({ booking }: { booking: BookingCompletion }) {
  const t = useStrings();
  const { language } = useLanguage();

  const [now, setNow] = useState(() => Date.now());
  const due = Date.parse(booking.completionDueAt ?? '');
  const running = !booking.completionHoldAt && due > now;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, [running]);
  function duration(ms: number) {
    const minutes = Math.ceil(ms / 60000);
    const hoursText = new Intl.NumberFormat(language, { style: 'unit', unit: 'hour' }).format(
      Math.floor(minutes / 60),
    );
    const minutesText = new Intl.NumberFormat(language, { style: 'unit', unit: 'minute' }).format(
      minutes % 60,
    );
    return [hoursText, minutesText].join(' ');
  }
  if (booking.completionHoldAt) {
    return (
      <p>
        <strong>{t.booking.completionPaused}</strong>{' '}
        {booking.completionRemainingMs != null && (
          <span>
            {t.booking.remainingAfterHold} {duration(booking.completionRemainingMs)}
          </span>
        )}
      </p>
    );
  }
  return booking.completionDueAt ? (
    <p>
      <strong>{t.booking.completionDue}</strong>{' '}
      <time dateTime={booking.completionDueAt}>
        {dateTime(booking.completionDueAt, language, SHOOT_TIME_ZONE)}
      </time>
      {running && (
        <span>
          {' '}
          · {t.booking.untilCompletion} {duration(due - now)}
        </span>
      )}
    </p>
  ) : (
    <p>{t.booking.completionUnscheduled}</p>
  );
}
