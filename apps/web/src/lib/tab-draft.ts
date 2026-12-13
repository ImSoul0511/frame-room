import { z, type ZodType } from 'zod';

export function readTabDraft<T>(key: string, schema: ZodType<T>): T | undefined {
  return readDraft(key, schema, 'sessionStorage');
}

export function readDraft<T>(
  key: string,
  schema: ZodType<T>,
  storage: 'localStorage' | 'sessionStorage',
): T | undefined {
  try {
    const value = window[storage].getItem(key);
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
  return writeDraft(key, value, 'sessionStorage');
}

export function writeDraft(
  key: string,
  value: unknown,
  storage: 'localStorage' | 'sessionStorage',
) {
  try {
    if (value === undefined) window[storage].removeItem(key);
    else window[storage].setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
