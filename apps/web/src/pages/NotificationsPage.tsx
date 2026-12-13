import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Action, Feedback, PageHeading, QueryState } from '../components/ui';
import { NotificationText, useNotificationTitle } from '../components/NotificationText';
import { useApi } from '../lib/hooks';
import { useStrings } from '../lib/i18n';
import {
  notificationDestination,
  useReadNotifications,
  useNotificationSummary,
  type NoticePage,
} from '../lib/notifications';

const PAGE_SIZE = 10;
const TITLE_LIMIT = 90;

export function NotificationsPage() {
  const t = useStrings();
  const titleOf = useNotificationTitle();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(PAGE_SIZE),
    unread: String(unreadOnly),
  });
  const list = useApi<NoticePage>(`/v1/me/notifications/pages?${params}`, true, 30000);
  const summary = useNotificationSummary();
  const mark = useReadNotifications();
  const read = useReadNotifications();
  const notices = list.data?.items.filter((notice) => !unreadOnly || !notice.readAt) ?? [];
  const hasUnread = Boolean(summary.data?.unreadCount) || notices.some((notice) => !notice.readAt);
  return (
    <>
      <PageHeading
        title={t.workspaceUi.notifications}
        subtitle={t.design.notificationDescription}
      />
      <div className="notification-toolbar">
        <div className="row wrap">
          <button
            type="button"
            className={unreadOnly ? 'chip' : 'chip selected'}
            aria-pressed={!unreadOnly}
            disabled={mark.isPending}
            onClick={() => {
              setUnreadOnly(false);
              setPage(1);
              setExpandedId(null);
            }}
          >
            {t.design.allNotices}
          </button>
          <button
            type="button"
            className={unreadOnly ? 'chip selected' : 'chip'}
            aria-pressed={unreadOnly}
            disabled={mark.isPending}
            onClick={() => {
              setUnreadOnly(true);
              setPage(1);
              setExpandedId(null);
            }}
          >
            {t.design.unread}
          </button>
        </div>
        <Action
          secondary
          disabled={!hasUnread}
          pending={mark.isPending}
          onClick={() =>
            mark.mutate(undefined, {
              onSuccess: () => {
                if (unreadOnly) setPage(1);
                setExpandedId(null);
              },
            })
          }
        >
          {t.workspaceUi.markAllRead}
        </Action>
      </div>
      <QueryState
        query={list}
        empty={list.isSuccess && !notices.length}
        emptyMessage={unreadOnly ? t.design.noUnread : undefined}
      />
      <Feedback error={mark.error ?? read.error} />
      <div className="notification-list">
        {notices.map((notice) => {
          const title = titleOf(notice);
          const destination = notificationDestination(notice);
          const characters = Array.from(title);
          const isLong = characters.length > TITLE_LIMIT;
          const expanded = expandedId === notice.id;
          const visibleTitle =
            isLong && !expanded ? `${characters.slice(0, TITLE_LIMIT).join('')}…` : title;
          return (
            <article
              className={`notification-card ${notice.readAt ? 'is-read' : ''}`}
              key={notice.id}
            >
              <NotificationText
                notice={notice}
                heading
                title={
                  destination ? (
                    <Link
                      to={destination}
                      onClick={() => {
                        if (!notice.readAt && !mark.isPending) read.mutate(notice.id);
                      }}
                    >
                      {visibleTitle}
                    </Link>
                  ) : (
                    visibleTitle
                  )
                }
              />
              {isLong ? (
                <button
                  type="button"
                  className="text-button notification-expand"
                  aria-expanded={expanded}
                  onClick={() => setExpandedId(expanded ? null : notice.id)}
                >
                  {expanded ? t.design.showLess : t.design.showMore}
                </button>
              ) : null}
            </article>
          );
        })}
      </div>
      {page > 1 || list.data?.hasMore ? (
        <nav className="notification-pagination" aria-label={t.design.notificationPagination}>
          <Action
            secondary
            disabled={page === 1 || list.isFetching || mark.isPending}
            onClick={() => {
              setPage((current) => Math.max(1, current - 1));
              setExpandedId(null);
            }}
          >
            {t.booking.previousPage}
          </Action>
          <span aria-live="polite">
            {t.design.pageLabel} {page}
          </span>
          <Action
            secondary
            disabled={!list.data?.hasMore || list.isFetching || mark.isPending}
            onClick={() => {
              setPage((current) => current + 1);
              setExpandedId(null);
            }}
          >
            {t.booking.nextPage}
          </Action>
        </nav>
      ) : null}
    </>
  );
}
