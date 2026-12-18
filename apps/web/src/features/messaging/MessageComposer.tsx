import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { InlineImage } from '../../components/InlineImage';
import { SendButton } from '../../components/SendButton';
import { Action, Feedback, FilePicker } from '../../components/ui';
import { isUnauthorized } from '../../lib/api';
import { useStrings } from '../../lib/i18n';
import { isTextComposition } from '../../lib/text-composition';

export function MessageComposer({
  senderLabel,
  text,
  attachment,
  image,
  isSending,
  failedSend,
  isUploading,
  error,
  uploadError,
  quickAction,
  packagePreview,
  onRemovePackage,
  onTextChange,
  onRemoveAttachment,
  onFile,
  onRetryUpload,
  onSubmit,
}: {
  senderLabel?: string;
  text: string;
  attachment: string | null;
  image?: File;
  isSending: boolean;
  failedSend?: { retry: () => void; discard: () => void };
  isUploading: boolean;
  error: Error | null;
  uploadError: Error | null;
  quickAction?: ReactNode;
  packagePreview?: ReactNode;
  onRemovePackage?: () => void;
  onTextChange: (value: string) => void;
  onRemoveAttachment: () => void;
  onFile: (image: File) => void;
  onRetryUpload: () => void;
  onSubmit: () => void;
}) {
  const t = useStrings();
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const area = input.current;
    if (!area) return;
    const fit = () => {
      area.style.height = 'auto';
      area.style.height = area.scrollHeight + area.offsetHeight - area.clientHeight + 'px';
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(area);
    return () => observer.disconnect();
  }, [text]);
  return (
    <form
      className="messenger-composer"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      onKeyDown={(event) => {
        if (
          event.target instanceof HTMLTextAreaElement &&
          event.key === 'Enter' &&
          !event.shiftKey &&
          !isTextComposition(event.nativeEvent)
        ) {
          event.preventDefault();
          onSubmit();
        }
      }}
    >
      {senderLabel ? <small className="messenger-sender-label">{senderLabel}</small> : null}
      {packagePreview && (
        <div className="messenger-attachment-ready">
          {packagePreview}
          <button type="button" onClick={onRemovePackage}>
            {t.delete}
          </button>
        </div>
      )}
      {image || attachment ? (
        <div className="messenger-attachment-ready">
          {image && (
            <InlineImage
              className="messenger-draft-preview"
              source={{ kind: 'local', value: image }}
              alt={t.messaging.imageAttached}
            />
          )}
          {isUploading || attachment ? (
            <span role="status">
              {isUploading ? t.messaging.imageUploading : t.explore.referenceReady}
            </span>
          ) : null}
          <button
            className="messenger-remove-attachment"
            type="button"
            disabled={isSending}
            onClick={onRemoveAttachment}
          >
            {t.delete}
          </button>
        </div>
      ) : null}
      <small className="messenger-composer-hint">{t.messaging.enterToSend}</small>
      <div className="messenger-composer-actions">
        <FilePicker
          label={t.project.addReference}
          icon={
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
            >
              <rect x="3" y="3" width="18" height="18" rx="4" />
              <circle cx="9" cy="9" r="2" />
              <path d="m4 19 5-5 3 3 5-6 4 4" />
            </svg>
          }
          accept="image/jpeg,image/png,image/webp"
          onFile={onFile}
          disabled={isUploading || isSending}
        />
        <textarea
          ref={input}
          className="messenger-composer-control"
          aria-label={t.workspaceUi.messages}
          rows={1}
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
          placeholder={t.messaging.typeMessage}
        />
        <div className="messenger-send-actions">
          {quickAction}
          <SendButton
            label={t.booking.send}
            pending={isSending}
            disabled={
              Boolean(failedSend) ||
              isUploading ||
              Boolean(uploadError) ||
              (!text.trim() && !attachment)
            }
          />
        </div>
      </div>
      {uploadError && (
        <>
          <Feedback
            error={
              isUnauthorized(uploadError)
                ? uploadError
                : new Error(`${t.messaging.imageUploadFailed} ${uploadError.message}`)
            }
          />
          {!isUnauthorized(uploadError) && (
            <Action secondary onClick={onRetryUpload} disabled={isSending}>
              {t.retry}
            </Action>
          )}
        </>
      )}
      {failedSend && (
        <div className="row wrap" role="group" aria-label={t.messaging.sendFailed}>
          <span>{t.messaging.sendFailed}</span>
          <button type="button" className="text-button" onClick={failedSend.retry}>
            {t.retry}
          </button>
          <button type="button" className="text-button" onClick={failedSend.discard}>
            {t.delete}
          </button>
        </div>
      )}
      <Feedback error={error} />
    </form>
  );
}
