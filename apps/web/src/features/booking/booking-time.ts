const SHOOT_OFFSET_MS = 7 * 60 * 60 * 1000;

export function shootTime(value: string) {
  return Date.parse(value ? `${value}+07:00` : '');
}

export function suggestedBookingEnd(start: string, durationMinutes: number) {
  const time = shootTime(start);
  if (!Number.isFinite(time) || !Number.isFinite(durationMinutes) || durationMinutes <= 0)
    return '';
  return new Date(time + durationMinutes * 60000 + SHOOT_OFFSET_MS).toISOString().slice(0, 16);
}
