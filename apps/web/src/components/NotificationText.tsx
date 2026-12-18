import type { ReactNode } from 'react';
import { dateTime } from '../lib/api';
import { useStrings } from '../lib/i18n';
import type { Notice } from '../lib/notifications';

export function useNotificationTitle() {
  const { workspaceUi } = useStrings();
  return (notice: Notice) => {
    const { inviter, projectTitle } = notice;
    if (notice.event === 'projectInvitation' && projectTitle && inviter) {
      return workspaceUi.projectInviteFrom.replace(/\{(inviter|title)\}/g, (_, key) =>
        key === 'inviter' ? inviter : projectTitle,
      );
    }
    return notice.event === 'newBooking'
      ? workspaceUi.newBookingReview
      : (workspaceUi[notice.event as keyof typeof workspaceUi] ?? workspaceUi.notifications);
  };
}

export function NotificationText({
  notice,
  title,
  heading = false,
}: {
  notice: Notice;
  title: ReactNode;
  heading?: boolean;
}) {
  const t = useStrings();
  const Title = heading ? 'h2' : 'strong';
  const Container = heading ? 'div' : 'span';
  return (
    <Container className="notification-text">
      <Title>{title}</Title>
      {notice.dueAt ? (
        <time dateTime={notice.dueAt}>
          {t.site.dueLabel} · {dateTime(notice.dueAt, undefined, 'Asia/Ho_Chi_Minh')}
        </time>
      ) : null}
      <small>
        <time dateTime={notice.createdAt}>{dateTime(notice.createdAt)}</time> ·{' '}
        <span>{notice.readAt ? t.design.read : t.design.unread}</span>
      </small>
    </Container>
  );
}
