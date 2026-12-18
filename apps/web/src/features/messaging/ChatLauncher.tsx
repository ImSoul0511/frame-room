import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { SessionExpired } from '../../components/SessionExpired';
import { isUnauthorized } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useStrings } from '../../lib/i18n';
import { isTextComposition } from '../../lib/text-composition';
import './messaging.css';
import { inboxUrl, useMessageActivity, useInbox, type InboxSelection } from './inbox-data';
import { useMessageReadState } from './readState';

const Inbox = lazy(() => import('./Inbox').then(({ Inbox }) => ({ default: Inbox })));
const AssistantThread = lazy(() =>
  import('../assistant/AssistantThread').then(({ AssistantThread }) => ({
    default: AssistantThread,
  })),
);

export function ChatLauncher() {
  const t = useStrings();
  const { pathname, search } = useLocation();
  const signingInAgain = pathname === '/auth' && new URLSearchParams(search).get('reauth') === '1';
  const { session, profile, profileError, onboardingRequired } = useAuth();
  const ready = Boolean(session && profile && !profileError && !onboardingRequired);
  const seen = useMessageReadState(session?.user.id);
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<InboxSelection>({});
  const [badgeReady, setBadgeReady] = useState(false);
  useEffect(() => {
    if (!ready || badgeReady) return;
    const timer = window.setTimeout(() => setBadgeReady(true), 3500);
    return () => window.clearTimeout(timer);
  }, [ready, badgeReady]);
  const threads = useInbox(ready && open, selection);
  const activity = useMessageActivity(ready && !open && badgeReady);
  const launcher = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const unread = (open ? threads.data : (activity.data ?? threads.data))?.some(
    (item) => item.latestIncomingMessageId && seen[item.id] !== item.latestIncomingMessageId,
  );
  const close = () => {
    setOpen(false);
    launcher.current?.focus();
  };
  useEffect(() => {
    const start = (event: Event) => {
      setSelection((event as CustomEvent<InboxSelection>).detail);
      setOpen(true);
      panel.current?.focus();
    };
    window.addEventListener('frameroom:open-chat', start);
    return () => window.removeEventListener('frameroom:open-chat', start);
  }, []);
  useEffect(() => {
    if (!open || signingInAgain) return;
    panel.current?.focus();
    const viewport = window.visualViewport;
    const resize = () => {
      const height = viewport?.height ?? window.innerHeight;
      panel.current?.style.setProperty('--chat-height', height + 'px');
      panel.current?.style.setProperty(
        '--chat-offset',
        Math.max(0, window.innerHeight - height - (viewport?.offsetTop ?? 0)) + 'px',
      );
      panel.current?.toggleAttribute('data-short', height < 540);
    };
    resize();
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !isTextComposition(event) &&
        !panel.current?.querySelector('dialog:modal')
      )
        close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
    };
  }, [open, signingInAgain]);
  if (signingInAgain) return null;
  return (
    <>
      {open && (
        <section
          className="chat-window"
          role="dialog"
          id="quick-chat"
          aria-labelledby="quick-chat-title"
          tabIndex={-1}
          ref={panel}
        >
          <header className="chat-window-bar">
            <h2 id="quick-chat-title">{t.workspaceUi.messages}</h2>
            {ready && (
              <Link
                to={inboxUrl(selection)}
                className="chat-icon"
                aria-label={t.messaging.expand}
                title={t.messaging.expand}
                onClick={close}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                >
                  <path d="M14 4h6v6M20 4l-7 7M10 20H4v-6m0 6 7-7" />
                </svg>
              </Link>
            )}
            <button
              type="button"
              className="chat-icon"
              onClick={close}
              aria-label={t.close}
              title={t.close}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </header>
          <Suspense
            fallback={
              <p className="loading" role="status">
                {t.pending}
              </p>
            }
          >
            {ready ? (
              <Inbox
                compact
                list={threads}
                selection={selection}
                onSelect={setSelection}
                onOpenProject={close}
              />
            ) : isUnauthorized(profileError) ? (
              <SessionExpired />
            ) : (
              <>
                <div className="chat-guest-signin-bar">
                  <span>{t.messaging.signIn}</span>
                  <Link className="button-link dark" to="/auth?next=%2Fmessages" onClick={close}>
                    {t.login}
                  </Link>
                </div>
                <AssistantThread onNavigate={close} />
              </>
            )}
          </Suspense>
        </section>
      )}
      <button
        ref={launcher}
        className="floating-chat"
        type="button"
        aria-expanded={open}
        aria-controls={open ? 'quick-chat' : undefined}
        aria-label={t.workspaceUi.messages}
        onClick={() => setOpen(!open)}
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden="true"
        >
          <path d="M20.5 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.3-1.1L3 20l1.1-4.7A8.5 8.5 0 1 1 20.5 11.5Z" />
          <path d="M8 10h8M8 13h5" />
        </svg>
        {unread && <span className="message-unread-dot" aria-label={t.messaging.unreadMessages} />}
      </button>
    </>
  );
}
