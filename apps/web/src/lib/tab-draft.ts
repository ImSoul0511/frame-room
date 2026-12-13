import { z, type ZodType } from 'zod';

export function readTabDraft<T>(key: string, schema: ZodType<T>): T | undefined {
  try {
    const value = sessionStorage.getItem(key);
    if (!value) return undefined;
    const parsed = schema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export function readMessageDraft(key: string[]) {
  return readTabDraft(
    JSON.stringify(key),
    z.object({
      submissionId: z.string().uuid(),
      text: z.string(),
      storagePath: z.string().nullable(),
    }),
  );
}

export function writeTabDraft(key: string, value: unknown) {
  try {
    if (value === undefined) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
