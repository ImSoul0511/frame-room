import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { UserAvatar } from '../../components/UserAvatar';
import { ExpandIcon } from '../../components/PhotoViewer';
import { useLanguage, useStrings } from '../../lib/i18n';
import { useApi } from '../../lib/hooks';
import type { Portfolio, ProviderDetail, Image } from '../../lib/types';
import { ReportButton } from '../../pages/SettingsPage';
import './portfolio-viewer.css';

export function PortfolioAuthor({ album }: { album: Portfolio }) {
  const { language } = useLanguage();
  const [params] = useSearchParams();
  const id = album.photographerId ?? album.studioId;
  const { data } = useApi<ProviderDetail>(
    '/v1/' + (album.ownerType === 'studio' ? 'studios' : 'photographers') + '/' + id,
    Boolean(id),
    undefined,
    60000,
  );
  const name = album.ownerName || data?.provider?.displayName;
  const project = params.get('project');
  const url =
    '/providers/' +
    album.ownerType +
    '/' +
    id +
    (project ? '?project=' + encodeURIComponent(project) : '');
  const date = Date.parse(album.publishedAt ?? '');
  return (
    <div className="album-author">
      {name && <UserAvatar name={name} avatarPath={data?.avatarPath} />}
      <div>
        {name && (id ? <Link to={url}>{name}</Link> : <strong>{name}</strong>)}
        {Number.isFinite(date) && (
          <time dateTime={album.publishedAt!}>
            {new Intl.DateTimeFormat(language, {
              dateStyle: 'long',
              timeZone: 'Asia/Ho_Chi_Minh',
            }).format(date)}
          </time>
        )}
      </div>
    </div>
  );
}

export function PortfolioMenu({
  album,
  photo,
  children,
  editing = false,
}: {
  album: Portfolio;
  photo?: Image;
  children?: ReactNode;
  editing?: boolean;
}) {
  const t = useStrings();
  const menu = useRef<HTMLDetailsElement>(null);
  const [copy, setCopy] = useState('');
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  return (
    <details
      className="album-menu"
      ref={menu}
      onKeyDown={(event) => {
        if (
          event.key === 'Escape' &&
          menu.current?.open &&
          !(event.target as HTMLElement).closest('.modal')
        ) {
          event.stopPropagation();
          event.preventDefault();
          menu.current.open = false;
          menu.current.querySelector('summary')?.focus();
        }
      }}
    >
      <summary aria-label={t.site.photoOptions} title={t.site.photoOptions}>
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
          {[5, 12, 19].map((cx) => (
            <circle cx={cx} cy="12" r="2" key={cx} />
          ))}
        </svg>
      </summary>
      <div>
        {(!editing || album.status === 'published') && (
          <button
            type="button"
            onClick={async () => {
              try {
                const url = editing
                  ? new URL(
                      '/portfolios/' + album.id + (photo ? '/photos/' + photo.id : ''),
                      location.origin,
                    ).href
                  : location.href;
                await navigator.clipboard.writeText(url);
                setCopy(t.site.linkCopied);
              } catch {
                setCopy(t.site.copyFailed);
              }
            }}
          >
            {copy || t.site.copyLink}
          </button>
        )}
        {children}
        {!editing && (
          <ReportButton
            targetType={photo ? 'portfolio_image' : 'portfolio'}
            targetId={photo?.id ?? album.id}
          />
        )}
      </div>
    </details>
  );
}

export function AlbumTags({
  album,
  photo,
  photos,
}: {
  album: Portfolio;
  photo?: Image;
  photos?: Image[];
}) {
  const t = useStrings();
  const { language } = useLanguage();
  const labels = new Set(
    [
      t.genreLabels[album.genre as keyof typeof t.genreLabels],
      ...[
        ...(album.tags ?? []),
        ...(photo?.tags ?? []),
        ...(photos?.flatMap((item) => item.tags ?? []) ?? []),
      ].map((tag) => (language === 'vi' ? tag.nameVi || tag.name : tag.name)),
    ].filter(Boolean),
  );
  const visible = photos ? [...labels].slice(0, 5) : [...labels];
  return labels.size ? (
    <ul className="album-tags">
      {visible.map((label) => (
        <li key={label}>{label}</li>
      ))}
      {labels.size > visible.length && (
        <li title={[...labels].slice(visible.length).join(', ')}>
          +{labels.size - visible.length}
        </li>
      )}
    </ul>
  ) : null;
}

function Picture({ photo, zoom }: { photo: Image; zoom: number }) {
  const t = useStrings();
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading');
  const frame = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = frame.current;
    if (node) {
      node.scrollLeft = (node.scrollWidth - node.clientWidth) / 2;
      node.scrollTop = (node.scrollHeight - node.clientHeight) / 2;
    }
  }, [zoom]);
  return (
    <div ref={frame} className="album-pan" data-zoom={zoom}>
      {state !== 'error' && photo.url ? (
        <img
          src={photo.url}
          alt={photo.caption || t.profileUi.photo}
          style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }}
          onError={() => setState('error')}
          onLoad={() => setState('ready')}
        />
      ) : (
        <div role="alert">
          {t.discovery.noImage}{' '}
          <button type="button" onClick={() => setState('loading')}>
            {t.retry}
          </button>
        </div>
      )}
      {state === 'loading' && photo.url && <progress aria-label={t.pending} />}
    </div>
  );
}

export function PortfolioViewer({
  photos,
  index,
  album,
  onClose,
  onChange,
  children,
  onEdit,
}: {
  photos: Image[];
  index: number;
  album: Portfolio;
  onClose: () => void;
  onChange: (index: number) => void;
  children?: ReactNode;
  onEdit?: () => void;
}) {
  const t = useStrings();
  const modal = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const activeThumb = useRef<HTMLButtonElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [scale, setScale] = useState<{ id: string; factor: number }>();
  const [full, setFull] = useState(false);
  const photo = photos[index];
  const zoom = scale?.id === photo.id ? scale.factor : 1;
  const multiple = photos.length > 1;
  const move = (next: number) => {
    setScale(undefined);
    onChange((next + photos.length) % photos.length);
  };
  const toggle = async () => {
    try {
      if (document.fullscreenElement === stage.current) await document.exitFullscreen();
      else await stage.current?.requestFullscreen?.();
    } catch {
      /* Browser can decline full screen. */
    }
  };
  useLayoutEffect(() => {
    const dialog = modal.current!;
    const active = document.activeElement;
    const y = window.scrollY;
    dialog.showModal();
    const sync = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      dialog.close();
      if (active instanceof HTMLElement && active.isConnected) {
        active.focus({ preventScroll: true });
        window.scrollTo({ top: y, behavior: 'instant' });
      }
    };
  }, []);
  useLayoutEffect(() => {
    const item = activeThumb.current;
    const strip = item?.parentElement;
    if (item && strip)
      strip.scrollLeft = item.offsetLeft - (strip.clientWidth - item.offsetWidth) / 2;
  }, [index]);
  const context = new URLSearchParams(location.search).get('project');
  const parent =
    '/portfolios/' + album.id + (context ? '?project=' + encodeURIComponent(context) : '');
  const start = Math.max(0, Math.min(index - 5, photos.length - 11));
  return (
    <dialog
      ref={modal}
      className="album-viewer"
      aria-label={t.profileUi.gallery}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (
          !multiple ||
          e.altKey ||
          e.ctrlKey ||
          e.metaKey ||
          (e.target as HTMLElement).closest('.album-menu,.modal,input,textarea,select')
        )
          return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          move(index + (e.key === 'ArrowLeft' ? -1 : 1));
        }
      }}
    >
      <div className="album-layout">
        <div className="album-stage" ref={stage}>
          <header>
            <button aria-label={t.close} type="button" onClick={onClose}>
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <path d="M5 5l14 14M19 5L5 19" />
              </svg>
            </button>
            <b aria-live="polite">
              {index + 1} / {photos.length}
            </b>
            <button
              aria-label={t.profileUi.avatarZoom + ' −'}
              disabled={zoom === 1}
              onClick={() => setScale({ id: photo.id, factor: zoom - 0.5 })}
            >
              −
            </button>
            <button
              className="album-zoom"
              aria-label={t.site.fitImage}
              onClick={() => setScale(undefined)}
            >
              {zoom * 100}%
            </button>
            <button
              aria-label={t.profileUi.avatarZoom + ' +'}
              disabled={zoom === 4}
              onClick={() => setScale({ id: photo.id, factor: zoom + 0.5 })}
            >
              +
            </button>
            {document.fullscreenEnabled && (
              <button
                aria-label={full ? t.site.exitFullscreen : t.site.fullscreen}
                onClick={toggle}
              >
                <ExpandIcon collapse={full} />
              </button>
            )}
          </header>
          <div
            className="album-canvas"
            onTouchStart={(e) => {
              touch.current =
                e.touches.length === 1
                  ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
                  : null;
            }}
            onTouchEnd={(e) => {
              const point = touch.current;
              touch.current = null;
              if (!point || zoom !== 1 || !multiple || !e.changedTouches.length) return;
              const dx = e.changedTouches[0].clientX - point.x,
                dy = e.changedTouches[0].clientY - point.y;
              if (Math.abs(dx) > 55 && Math.abs(dx) > 1.5 * Math.abs(dy))
                move(index + (dx < 0 ? 1 : -1));
            }}
          >
            <Picture key={photo.id + photo.url} photo={photo} zoom={zoom} />
            {multiple &&
              [-1, 1].map((d) => (
                <button
                  type="button"
                  key={d}
                  className={d === -1 ? 'album-prev' : 'album-next'}
                  aria-label={d < 0 ? t.profileUi.previous : t.profileUi.next}
                  onClick={() => move(index + d)}
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d={d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
                  </svg>
                </button>
              ))}
          </div>
          {multiple && (
            <nav className="album-strip" aria-label={t.site.photoStrip}>
              {photos.slice(start, start + 11).map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  ref={start + i === index ? activeThumb : null}
                  aria-current={start + i === index ? 'true' : undefined}
                  aria-label={t.profileUi.photo + ' ' + (start + i + 1)}
                  onClick={() => move(start + i)}
                >
                  <img src={p.thumbnailUrl || p.url} alt="" loading="lazy" />
                </button>
              ))}
            </nav>
          )}
        </div>
        <aside className="album-info">
          <header>
            <PortfolioAuthor album={album} />
            <PortfolioMenu key={photo.id} album={album} photo={photo} editing={Boolean(onEdit)}>
              {children}
            </PortfolioMenu>
          </header>
          <div className="album-copy">
            <h2>{album.title}</h2>
            {album.description && <p>{album.description}</p>}
            <AlbumTags album={album} photo={photo} />
          </div>
          {photo.caption && (
            <section aria-live="polite">
              <h3>{t.site.photoNote}</h3>
              <p>{photo.caption}</p>
            </section>
          )}
          {onEdit && (
            <button type="button" className="button-link" onClick={onEdit}>
              {t.portfolio.editPhoto}
            </button>
          )}
          {onEdit ? (
            <button className="text-button" type="button" onClick={onClose}>
              {t.site.viewAlbum}
            </button>
          ) : (
            <Link
              className="album-parent"
              to={parent}
              onClick={(e) => {
                if (
                  !e.ctrlKey &&
                  !e.metaKey &&
                  location.pathname.split('/').includes('photos') &&
                  modal.current?.closest('.portfolio-post')
                ) {
                  e.preventDefault();
                  onClose();
                }
              }}
            >
              {t.site.viewAlbum}
              <span aria-hidden="true">→</span>
            </Link>
          )}
        </aside>
      </div>
    </dialog>
  );
}
