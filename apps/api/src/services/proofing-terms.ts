import { z } from 'zod';
export function proofingTerms(b: { serviceSnapshot?: unknown }) {
  const parsed = z
    .object({
      selectionQuota: z.number().int().min(0).max(200000).nullish(),
      revisionLimit: z.number().int().min(0).max(100).nullish(),
      retouchedCount: z.number().int().nonnegative().optional(),
      proofingMode: z.enum(['select', 'album', 'print']).optional(),
    })
    .safeParse(b.serviceSnapshot);
  const terms = parsed.data;
  return {
    quota: terms?.selectionQuota ?? Math.min(200, Math.max(1, terms?.retouchedCount ?? 5)),
    revisions: terms?.revisionLimit ?? 2,
    mode: terms?.proofingMode,
  };
}
