import { Link, useParams } from 'react-router-dom';
import { useStrings } from '../../lib/i18n';
import { dateTime } from '../../lib/api';
import { InlineImage } from '../../components/InlineImage';
import { UserAvatar } from '../../components/UserAvatar';
import type { Message } from './types';

export function MessageBubble({
  message,
  name,
  isOwn,
  pendingStatus,
  pendingImage,
  avatarPath,
  onOpen,
}: {
  message: Message;
  name: string;
  isOwn: boolean;
  pendingStatus?: string;
  pendingImage?: File;
  avatarPath?: string | null;
  onOpen?: (src: string) => void;
}) {
  const t = useStrings();
  const { studioId } = useParams();
  const bookingInvitation = message.type === 'system' && message.text === 'booking_requested';
  const serviceLink =
    message.type === 'text'
      ? message.text.match(/\n(\/services\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i)
      : null;
  const text = serviceLink ? message.text.slice(0, serviceLink.index) : message.text;
  const hasBubble = Boolean(text || serviceLink || message.bookingId || message.type === 'system');
  if (message.type === 'system' && !message.bookingId) {
    return (
      <article className="messenger-system-message">
        <time dateTime={message.createdAt}>{dateTime(message.createdAt)}</time>
        <p>{t.statuses[message.text as keyof typeof t.statuses] ?? message.text}</p>
      </article>
    );
  }

  return (
    <article className={`messenger-message ${isOwn ? 'is-own' : ''}`}>
      <UserAvatar name={name} avatarPath={avatarPath} className="messenger-avatar" />
      <div className="messenger-message-content">
        <div className="messenger-message-meta">
          <strong>{name}</strong>
          <time dateTime={message.createdAt}>
            {isOwn && !pendingStatus && message.storagePath ? t.messaging.imageSent + ' · ' : ''}
            {dateTime(message.createdAt)}
          </time>
        </div>
        {hasBubble && (
          <div className="messenger-bubble">
            {bookingInvitation ? (
              <>
                <strong>{t.messaging.bookingInvitation}</strong>
                {message.bookingServiceName && <p>{message.bookingServiceName}</p>}
              </>
            ) : message.type === 'system' ? (
              <small>{t.messaging.bookingUpdate}</small>
            ) : null}
            {text && !bookingInvitation ? (
              <p>
                {message.type === 'system'
                  ? (t.statuses[text as keyof typeof t.statuses] ?? text)
                  : text}
              </p>
            ) : null}
            {serviceLink && !pendingStatus ? (
              <Link
                target={studioId ? '_blank' : undefined}
                rel="noopener noreferrer"
                to={serviceLink[1]}
              >
                {t.messaging.viewService}
              </Link>
            ) : null}
            {message.bookingId ? (
              <Link to={`${studioId ? '/studio/' + studioId : ''}/bookings/${message.bookingId}`}>
                {bookingInvitation ? t.messaging.viewBooking : t.booking.title}
              </Link>
            ) : null}
          </div>
        )}
        {message.storagePath && (pendingImage || !pendingStatus) ? (
          <InlineImage
            className="messenger-image"
            onOpen={pendingStatus ? undefined : onOpen}
            alt={t.messaging.imageAttached}
            source={
              pendingImage
                ? { kind: 'local', value: pendingImage }
                : { kind: 'message', value: `/v1/conversation-messages/${message.id}/file` }
            }
          />
        ) : null}
        {pendingStatus ? (
          <small className="messenger-send-status" role="status">
            {pendingStatus}
          </small>
        ) : null}
      </div>
    </article>
  );
}
