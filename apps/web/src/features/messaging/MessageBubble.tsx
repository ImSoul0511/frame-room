import { Link } from 'react-router-dom';
import { useStrings } from '../../lib/i18n';
import { dateTime } from '../../lib/api';
import { UserAvatar } from '../../components/UserAvatar';
import { MessageAttachment } from '../booking/MessageAttachment';
import type { Message } from './types';

export function MessageBubble({
  message,
  name,
  isOwn,
  pendingStatus,
  avatarPath,
}: {
  message: Message;
  name: string;
  isOwn: boolean;
  pendingStatus?: string;
  avatarPath?: string | null;
}) {
  const t = useStrings();
  const bookingInvitation = message.type === 'system' && message.text === 'booking_requested';
  const serviceLink =
    message.type === 'text'
      ? message.text.match(/\n(\/services\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i)
      : null;
  const text = serviceLink ? message.text.slice(0, serviceLink.index) : message.text;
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
          <time dateTime={message.createdAt}>{dateTime(message.createdAt)}</time>
        </div>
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
            <Link to={serviceLink[1]}>{t.messaging.viewService}</Link>
          ) : null}
          {message.bookingId ? (
            <Link to={`/bookings/${message.bookingId}`}>
              {bookingInvitation ? t.messaging.viewBooking : t.booking.title}
            </Link>
          ) : null}
          {message.storagePath ? (
            pendingStatus ? (
              <small>{t.messaging.imageAttached}</small>
            ) : (
              <MessageAttachment messageId={message.id} />
            )
          ) : null}
          {pendingStatus ? <small role="status">{pendingStatus}</small> : null}
        </div>
      </div>
    </article>
  );
}
