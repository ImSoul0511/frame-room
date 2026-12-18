import { useEffect, useState } from 'react';
import { useVisible } from '../features/catalog/use-visible';
import { api, isUnauthorized, RequestError, supabase } from '../lib/api';
import { useStrings } from '../lib/i18n';
import { SessionExpired } from './SessionExpired';
import './inline-image.css';

type Source =
  { kind: 'signed' | 'message' | 'reference'; value: string } | { kind: 'local'; value: File };

async function loadImage(kind: Source['kind'], value: string, signal: AbortSignal) {
  if (kind === 'signed') return (await api<{ url: string }>(value, { signal })).url;

  const { bucket, storagePath } =
    kind === 'message'
      ? await api<{ bucket: string; storagePath: string }>(value, { signal })
      : { bucket: 'brief-references', storagePath: value };
  if (!supabase) throw new RequestError(503, 'storage_not_configured');
  const { data, error } = await supabase.storage.from(bucket).download(storagePath, {}, { signal });
  if (error || !data) {
    const status = error?.status ?? 503;
    const reason = status === 401 ? 'invalid_session' : status === 403 ? 'forbidden' : 'not_found';
    throw new RequestError(status, status >= 500 ? 'network_unavailable' : reason);
  }
  return data;
}

export function InlineImage({
  source: { kind, value },
  alt,
  className,
  onOpen,
}: {
  source: Source;
  alt: string;
  className?: string;
  onOpen?: (src: string) => void;
}) {
  const t = useStrings();
  const { ref, visible } = useVisible<HTMLDivElement>();
  const [preview, setPreview] = useState<{ src: string } | { error: RequestError } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const shouldLoad = visible || kind === 'local';

  useEffect(() => {
    if (!shouldLoad) return;
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(30_000);
    const signal = AbortSignal.any([controller.signal, timeout]);
    let objectUrl: string | undefined;
    const load = async () => {
      const image = typeof value === 'string' ? await loadImage(kind, value, signal) : value;
      signal.throwIfAborted();
      if (typeof image === 'string') {
        setPreview({ src: image });
      } else {
        objectUrl = URL.createObjectURL(image);
        setPreview({ src: objectUrl });
      }
    };
    void load().catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setPreview({
        error: timeout.aborted
          ? new RequestError(408, 'image_load_timeout')
          : error instanceof RequestError
            ? error
            : new RequestError(503, 'generic'),
      });
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attempt, kind, shouldLoad, value]);

  const error = preview && 'error' in preview ? preview.error : null;
  return (
    <div className={className ? `inline-image ${className}` : 'inline-image'} ref={ref}>
      {preview && 'src' in preview ? (
        <img
          src={preview.src}
          alt={alt}
          decoding="async"
          onError={() => setPreview({ error: new RequestError(422, 'invalid_image') })}
        />
      ) : null}
      {onOpen && preview && 'src' in preview && (
        <button
          type="button"
          className="inline-image-open"
          aria-label={t.site.fullscreen + ' · ' + alt}
          onClick={() => onOpen(preview.src)}
        />
      )}
      {shouldLoad && !preview ? <small role="status">{t.messaging.imageLoading}</small> : null}
      {error &&
        (isUnauthorized(error) ? (
          <SessionExpired />
        ) : (
          <div className="inline-image-feedback">
            <div role="alert">
              <strong>{t.messaging.imageUnavailable}</strong>
              <p>{error.message}</p>
            </div>
            {kind !== 'local' && (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setPreview(null);
                  setAttempt((value) => value + 1);
                }}
              >
                {t.retry}
              </button>
            )}
          </div>
        ))}
    </div>
  );
}
