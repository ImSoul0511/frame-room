import { TextArea } from '@astryxdesign/core/TextArea';
import { useEffect, useRef, type ReactNode } from 'react';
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
  isUploading,
  error,
  uploadError,
  quickAction,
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
  isUploading: boolean;
  error: Error | null;
  uploadError: Error | null;
  quickAction?: ReactNode;
  onTextChange: (value: string) => void;
  onRemoveAttachment: () => void;
  onFile: (image: File) => void;
  onRetryUpload: () => void;
  onSubmit: () => void;
}) {
  const t = useStrings();
  const preview = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const element = preview.current;
    if (!image || !element) return;
    const url = URL.createObjectURL(image);
    element.hidden = false;
    element.src = url;
    return () => URL.revokeObjectURL(url);
  }, [image]);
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
      <TextArea
        label={t.workspaceUi.messages}
        isLabelHidden
        isDisabled={isSending}
        rows={2}
        value={text}
        onChange={onTextChange}
        placeholder={t.messaging.typeMessage}
        containerClassName="messenger-composer-field"
        controlClassName="messenger-composer-control"
      />
      <small className="messenger-composer-hint">{t.messaging.enterToSend}</small>
      {image || attachment ? (
        <div className="messenger-attachment-ready">
          {image && (
            <img
              ref={preview}
              className="messenger-draft-preview"
              alt={t.messaging.imageAttached}
              onError={(event) => (event.currentTarget.hidden = true)}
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
            disabled={isUploading || isSending}
            onClick={onRemoveAttachment}
          >
            {t.delete}
          </button>
        </div>
      ) : null}
      <div className="messenger-composer-actions">
        <FilePicker
          label={t.project.addReference}
          accept="image/jpeg,image/png,image/webp"
          onFile={onFile}
          disabled={isUploading || isSending}
        />
        <div className="messenger-send-actions">
          {quickAction}
          <Action
            type="submit"
            pending={isSending}
            disabled={isUploading || Boolean(uploadError) || (!text.trim() && !attachment)}
          >
            {t.booking.send}
          </Action>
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
      <Feedback error={error} />
    </form>
  );
}
