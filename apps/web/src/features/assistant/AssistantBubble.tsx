import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, RequestError } from '../../lib/api';
import { useLanguage, useStrings } from '../../lib/i18n';
import './assistant.css';

interface AssistantSource {
  title: string;
  source: string;
  routes: string[];
}

interface AssistantChatResponse {
  reply: string;
  sources: AssistantSource[];
  model: string;
}

interface BubbleMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  sources?: AssistantSource[];
}

const ROUTE_LABELS: Record<string, { en: string; vi: string }> = {
  '/home': { en: 'Home', vi: 'Trang chủ' },
  '/explore': { en: 'Explore', vi: 'Khám phá' },
  '/photographers': { en: 'Photographers', vi: 'Nhiếp ảnh gia' },
  '/studios': { en: 'Studios', vi: 'Studio' },
  '/projects': { en: 'Projects', vi: 'Dự án' },
  '/bookings': { en: 'Bookings', vi: 'Lịch chụp' },
  '/messages': { en: 'Messages', vi: 'Tin nhắn' },
  '/portfolio': { en: 'Portfolio', vi: 'Hồ sơ ảnh' },
  '/studio': { en: 'Studio workspace', vi: 'Quản lý Studio' },
  '/profile': { en: 'Profile', vi: 'Hồ sơ cá nhân' },
  '/settings': { en: 'Settings', vi: 'Cài đặt' },
  '/notifications': { en: 'Notifications', vi: 'Thông báo' },
  '/support': { en: 'Help centre', vi: 'Trung tâm hỗ trợ' },
  '/community': { en: 'Guidelines', vi: 'Quy tắc cộng đồng' },
  '/privacy': { en: 'Privacy', vi: 'Quyền riêng tư' },
  '/about': { en: 'About', vi: 'Giới thiệu' },
  '/auth': { en: 'Sign in', vi: 'Đăng nhập' },
  '/auth?mode=reset': { en: 'Reset password', vi: 'Đặt lại mật khẩu' },
};

const KNOWN_ROUTES = Object.keys(ROUTE_LABELS).sort((a, b) => b.length - a.length);

function collectQuickRoutes(content: string, sources: AssistantSource[] | undefined): string[] {
  const unique = new Set<string>();
  const lower = content.toLowerCase();

  // If the assistant explicitly points to the Help centre, prioritize /support.
  if (
    lower.includes('trung tâm hỗ trợ') ||
    lower.includes('help centre') ||
    lower.includes('/support')
  ) {
    unique.add('/support');
  }

  if (sources) {
    for (const source of sources) {
      for (const route of source.routes) {
        if (route in ROUTE_LABELS) {
          unique.add(route);
        }
      }
    }
  }

  for (const route of KNOWN_ROUTES) {
    const escaped = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_?=-])`).test(content)) {
      unique.add(route);
    }
  }

  return [...unique].slice(0, 3);
}

function cleanReplyText(text: string, language: 'en' | 'vi'): string {
  let cleaned = text
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?:;]|$)/g, '$1$2')
    .replace(/^>\s?/gm, '');

  // Replace any stray raw route path with its friendly localized page name.
  for (const route of KNOWN_ROUTES) {
    const label = ROUTE_LABELS[route]?.[language];
    if (!label) continue;
    const escaped = route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(
      new RegExp(`(?<![A-Za-z0-9_-])${escaped}(?![A-Za-z0-9_?=-])`, 'g'),
      label,
    );
  }

  return cleaned.trim();
}

export function AssistantBubble() {
  const t = useStrings();
  const { language } = useLanguage();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [messages, setMessages] = useState<BubbleMessage[]>([]);

  const launcherRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const nextIdRef = useRef(0);
  const nextId = (prefix: string) => {
    nextIdRef.current += 1;
    return `${prefix}-${nextIdRef.current}`;
  };

  const close = () => {
    setOpen(false);
    launcherRef.current?.focus();
  };

  useEffect(() => {
    const onClose = () => setOpen(false);
    window.addEventListener('frameroom:close-assistant', onClose);
    return () => window.removeEventListener('frameroom:close-assistant', onClose);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [open, messages, pending]);

  const sendQuestion = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || pending) return;

    const history = messages
      .filter(
        (item): item is BubbleMessage & { role: 'user' | 'assistant' } => item.role !== 'error',
      )
      .slice(-6)
      .map((item) => ({ role: item.role, content: item.content }));

    const userMsg: BubbleMessage = {
      id: nextId('user'),
      role: 'user',
      content: text,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setPending(true);

    try {
      const result = await api<AssistantChatResponse>('/v1/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          language,
          history,
        }),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: nextId('bot'),
          role: 'assistant',
          content: result.reply,
          sources: result.sources,
        },
      ]);
    } catch (error) {
      const message = error instanceof RequestError ? error.message : t.errors.generic;
      setMessages((prev) => [
        ...prev,
        {
          id: nextId('err'),
          role: 'error',
          content: message,
        },
      ]);
    } finally {
      setPending(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void sendQuestion(input);
  };

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendQuestion(input);
    }
  };

  return (
    <>
      {open && (
        <section
          className="assistant-window"
          role="dialog"
          id="frameroom-assistant"
          aria-labelledby="frameroom-assistant-title"
          ref={panelRef}
        >
          <header className="assistant-bar">
            <div className="assistant-bar-title">
              <h2 id="frameroom-assistant-title">{t.helpAssistant.title}</h2>
              <p>{t.helpAssistant.subtitle}</p>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                className="assistant-icon-btn"
                onClick={() => setMessages([])}
                aria-label={t.helpAssistant.clearLabel}
                title={t.helpAssistant.clearLabel}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  aria-hidden="true"
                >
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
              </button>
            )}
            <button
              type="button"
              className="assistant-icon-btn"
              onClick={close}
              aria-label={t.helpAssistant.closeLabel}
              title={t.helpAssistant.closeLabel}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden="true"
              >
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </header>

          <div className="assistant-messages" aria-live="polite">
            <div className="assistant-msg bot">{t.helpAssistant.greeting}</div>

            {messages.length === 0 && (
              <div className="assistant-prompts">
                {t.helpAssistant.prompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="assistant-prompt-chip"
                    disabled={pending}
                    onClick={() => void sendQuestion(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {messages.map((item) => {
              const displayContent =
                item.role === 'assistant' ? cleanReplyText(item.content, language) : item.content;
              const routes =
                item.role === 'assistant' ? collectQuickRoutes(item.content, item.sources) : [];
              return (
                <div
                  key={item.id}
                  className={`assistant-msg ${item.role === 'assistant' ? 'bot' : item.role}`}
                >
                  <div>{displayContent}</div>
                  {routes.length > 0 && (
                    <div className="assistant-sources">
                      <span>{t.helpAssistant.sourcesLabel}:</span>
                      {routes.map((route) => (
                        <Link
                          key={route}
                          to={route}
                          className="assistant-route-link"
                          onClick={close}
                        >
                          {ROUTE_LABELS[route]?.[language] ?? route}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {pending && <div className="assistant-thinking">{t.helpAssistant.thinking}</div>}
            <div ref={scrollEndRef} />
          </div>

          <form className="assistant-composer" onSubmit={handleSubmit}>
            <textarea
              rows={1}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleTextareaKeyDown}
              placeholder={t.helpAssistant.placeholder}
              aria-label={t.helpAssistant.placeholder}
              disabled={pending}
              maxLength={1000}
            />
            <button
              type="submit"
              className="assistant-send-btn"
              disabled={pending || !input.trim()}
            >
              {t.helpAssistant.send}
            </button>
          </form>
        </section>
      )}

      <button
        ref={launcherRef}
        className="floating-assistant"
        type="button"
        aria-expanded={open}
        aria-controls={open ? 'frameroom-assistant' : undefined}
        aria-label={t.helpAssistant.openLabel}
        title={t.helpAssistant.title}
        onClick={() =>
          setOpen((value) => {
            const next = !value;
            if (next) window.dispatchEvent(new CustomEvent('frameroom:close-chat'));
            return next;
          })
        }
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3Z" />
          <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" />
        </svg>
      </button>
    </>
  );
}
