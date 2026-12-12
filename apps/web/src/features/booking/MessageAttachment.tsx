import { useEffect, useRef, useState } from 'react';
import { SessionExpired } from '../../components/SessionExpired';
import { Modal } from '../../components/ui';
import { api, isUnauthorized, RequestError, supabase } from '../../lib/api';
import { useStrings } from '../../lib/i18n';
import { useVisible } from '../catalog/use-visible';

export function MessageAttachment({ messageId }: { messageId: string }) {
  const t = useStrings();
  const { ref, visible } = useVisible<HTMLDivElement>();
  const trigger = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState<{ src: string } | { error: RequestError } | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(30000);
    const signal = AbortSignal.any([controller.signal, timeout]);
    let url: string | undefined;
    const load = async () => {
      const { bucket, storagePath } = await api<{ bucket: string; storagePath: string }>(
        `/v1/conversation-messages/${messageId}/file`,
        { signal },
      );
      if (!supabase) throw new RequestError(503, 'storage_not_configured');
      const { data, error } = await supabase.storage
        .from(bucket)
        .download(storagePath, {}, { signal });
      signal.throwIfAborted();
      if (error || !data) {
        const status = error?.status ?? 503;
        const reason =
          status === 401 ? 'invalid_session' : status === 403 ? 'forbidden' : 'not_found';
        throw new RequestError(status, status >= 500 ? 'network_unavailable' : reason);
      }
      url = URL.createObjectURL(data);
      setPreview({ src: url });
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
      if (url) URL.revokeObjectURL(url);
    };
  }, [attempt, messageId, visible]);

  const src = preview && 'src' in preview ? preview.src : undefined;
  const error = preview && 'error' in preview ? preview.error : null;
  const loading = visible && !error && (!src || loadedSrc !== src);

  return (
    <div className="messenger-image" ref={ref}>
      {loading && <span role="status">{t.messaging.imageLoading}</span>}
      {error && (
        <div className="messenger-image-feedback">
          {isUnauthorized(error) ? (
            <SessionExpired />
          ) : (
            <>
              <div role="alert">
                <strong>{t.messaging.imageUnavailable}</strong>
                <p>{error.message}</p>
              </div>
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
            </>
          )}
        </div>
      )}
      {src && (
        <>
          <button
            type="button"
            ref={trigger}
            hidden={loading}
            aria-label={t.messaging.viewImage}
            aria-haspopup="dialog"
            onClick={() => setExpanded(true)}
          >
            <img
              src={src}
              alt={t.messaging.imageAttached}
              decoding="async"
              onLoad={() => setLoadedSrc(src)}
              onError={() => setPreview({ error: new RequestError(422, 'invalid_image') })}
            />
          </button>
          {expanded && (
            <Modal
              title={t.messaging.imageAttached}
              onClose={() => {
                setExpanded(false);
                requestAnimationFrame(() => trigger.current?.focus());
              }}
            >
              <img className="messenger-image-full" src={src} alt={t.messaging.imageAttached} />
            </Modal>
          )}
        </>
      )}
      {!visible && <small>{t.messaging.imageAttached}</small>}
    </div>
  );
}
