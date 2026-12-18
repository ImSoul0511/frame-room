import { useEffect, useState } from 'react';

export function useBookingClock(scheduledStart?: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const next = Date.parse(scheduledStart ?? '');
    let timer: number;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (next > time) timer = window.setTimeout(tick, Math.min(next - time, 2147483647));
    };
    timer = window.setTimeout(tick, 0);
    return () => window.clearTimeout(timer);
  }, [scheduledStart]);
  return now;
}
