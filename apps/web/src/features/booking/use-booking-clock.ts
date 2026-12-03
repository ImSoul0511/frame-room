import { useEffect, useState } from 'react';
import { shootConfirmationWindowMs } from '@frameroom/shared';

export function useBookingClock(scheduledStart?: string, scheduledEnd?: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const end = Date.parse(scheduledEnd ?? '');
    const deadlines = [Date.parse(scheduledStart ?? ''), end, end + shootConfirmationWindowMs];
    let timer: number;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      const next = Math.min(...deadlines.filter((deadline) => deadline > time));
      if (Number.isFinite(next)) timer = window.setTimeout(tick, Math.min(next - time, 2147483647));
    };
    timer = window.setTimeout(tick, 0);
    return () => window.clearTimeout(timer);
  }, [scheduledStart, scheduledEnd]);
  return now;
}
