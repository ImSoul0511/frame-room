import type { BriefContent } from '@frameroom/shared';

type Value = string | number | string[] | undefined;
export type BriefChange = { key: string; before: Value; after: Value };

function normalized(value: Value, key: string) {
  if (value == null || value === '') return '';
  if (Array.isArray(value))
    return JSON.stringify(key === 'referencePaths' ? [...value].sort() : value);
  if (key.endsWith('At') || key.startsWith('scheduled')) {
    const time = Date.parse(String(value));
    if (Number.isFinite(time)) return String(time);
  }
  return String(value);
}

export function briefDiff(before: BriefContent, after: BriefContent): BriefChange[] {
  const oldValues: Record<string, Value> = {
    ...before,
    ...before.requirements,
    requirements: undefined,
  };
  const newValues: Record<string, Value> = {
    ...after,
    ...after.requirements,
    requirements: undefined,
  };
  return [...new Set([...Object.keys(oldValues), ...Object.keys(newValues)])]
    .filter(
      (key) =>
        key !== 'requirements' &&
        normalized(oldValues[key], key) !== normalized(newValues[key], key),
    )
    .map((key) => ({ key, before: oldValues[key], after: newValues[key] }));
}
