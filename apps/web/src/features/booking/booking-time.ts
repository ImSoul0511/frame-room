const SHOOT_OFFSET_MS = 7 * 60 * 60 * 1000;

export function shootTime(value: string) {
  return Date.parse(value ? `${value}+07:00` : '');
}

export function shootLocalDateTime(time: number) {
  const date = new Date(time + SHOOT_OFFSET_MS);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 16) : '';
}
