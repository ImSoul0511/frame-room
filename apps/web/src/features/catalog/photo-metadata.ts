import { photoCaptionLimit } from '@frameroom/shared';
import { RequestError, type RequestErrorDetail } from '../../lib/api';

type PhotoField = 'caption' | 'provenance' | 'tagIds';

// Match the shared Zod schema, including trimming and UTF-16 length.
export const photoCaptionLength = (caption: string) => caption.trim().length;
export const isPhotoCaptionTooLong = (caption: string) =>
  photoCaptionLength(caption) > photoCaptionLimit;

function metadataField({ field }: RequestErrorDetail): PhotoField | undefined {
  const key = field?.split('.')[0];
  if (key === 'caption' || key === 'provenance' || key === 'tagIds') return key;
}

const isFieldValidation = (error: Error | null | undefined): error is RequestError =>
  error instanceof RequestError && (error.status === 400 || error.status === 422);

export function photoFieldIssue(error: Error | null | undefined, field: PhotoField) {
  return isFieldValidation(error)
    ? error.details.find((issue) => metadataField(issue) === field)
    : undefined;
}

// Leave network, server and file errors in the submission feedback.
export function photoSubmitError(error?: Error | null) {
  if (!isFieldValidation(error) || !error.details.length) return error;
  const remaining = error.details.filter((issue) => !metadataField(issue));
  return remaining.length
    ? new RequestError(error.status, remaining[0].reason ?? error.reason, remaining)
    : undefined;
}

export function clearPhotoFieldErrors(
  error: Error | undefined,
  changes: Partial<Record<PhotoField, unknown>>,
) {
  if (!isFieldValidation(error) || !error.details.length) return error;
  const remaining = error.details.filter((issue) => {
    const field = metadataField(issue);
    return !field || !(field in changes);
  });
  if (remaining.length === error.details.length) return error;
  return remaining.length
    ? new RequestError(error.status, remaining[0].reason ?? error.reason, remaining)
    : undefined;
}
