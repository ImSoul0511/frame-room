import { useLanguage, useStrings } from '../../lib/i18n';
import { SHOOT_TIME_ZONE } from './booking-schedule';

export function BookingTimeRange({ start, end }: { start: string; end: string }) {
  const { language } = useLanguage();
  const t = useStrings();
  const format = new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-GB', {
    timeZone: SHOOT_TIME_ZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23',
  });
  return (
    <span className="booking-time-range">
      <time dateTime={start} aria-label={`${t.booking.start}: ${format.format(new Date(start))}`}>
        {format.format(new Date(start))}
      </time>
      <span aria-hidden="true">–</span>
      <time dateTime={end} aria-label={`${t.booking.end}: ${format.format(new Date(end))}`}>
        {format.format(new Date(end))}
      </time>
    </span>
  );
}
