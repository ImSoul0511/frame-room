import { coverFrameStyle } from '../catalog/cover-frame';
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ProviderWorks } from './ProviderWorks';
import type { Service } from '@frameroom/shared';
import type { ProviderDetail } from '../../lib/types';
import { currency, profileImageUrl } from '../../lib/api';
import { useStrings } from '../../lib/i18n';
import { Action } from '../../components/ui';
import { UserAvatar } from '../../components/UserAvatar';
import { ReportButton } from '../../pages/SettingsPage';

export function ProviderProfile({
  detail,
  onBook,
  onContact,
  canRequest = true,
  coverAction,
  avatar,
  availability,
  serviceManager,
}: {
  detail: ProviderDetail;
  onBook: (service: Service) => void;
  onContact?: () => void;
  canRequest?: boolean;
  coverAction?: ReactNode;
  avatar?: ReactNode;
  availability?: ReactNode;
  serviceManager?: ReactNode;
}) {
  const t = useStrings();
  const { provider, services, portfolios, reviews } = detail;
  const [params, setParams] = useSearchParams();
  const { pathname, search, hash } = useLocation();
  const serviceOrigin = { serviceBack: pathname + search + hash };
  const tabs = ['works', 'about', 'services', 'reviews'] as const;
  const tab = tabs.find((key) => key === params.get('tab')) ?? 'works';
  const project = params.get('project');
  const servicePath = (id: string) =>
    `/services/${id}${project ? `?project=${encodeURIComponent(project)}` : ''}`;
  const [failedCover, setFailedCover] = useState<string>();
  const customCover = profileImageUrl('profile-covers', detail.coverPath);
  const cover = customCover && customCover !== failedCover ? customCover : null;
  return (
    <div className={coverAction ? 'public-profile account-overview' : 'public-profile'}>
      <div className={coverAction ? 'account-portrait' : undefined}>
        <div
          className={`profile-cover ${cover ? 'profile-cover-custom' : 'profile-cover-empty'}`}
          style={cover ? coverFrameStyle : undefined}
        >
          {cover ? (
            <img src={cover} alt="" onError={() => setFailedCover(cover)} />
          ) : (
            <span aria-hidden="true">FrameRoom.</span>
          )}
          <span className="profile-kind">{t.explore[provider.type]}</span>
          {coverAction}
        </div>
        <header className="profile-identity">
          {avatar ?? (
            <UserAvatar
              name={provider.displayName}
              avatarPath={detail.avatarPath}
              className="profile-monogram"
            />
          )}
          <div className="profile-name">
            <p className="eyebrow">{provider.city || t.eyebrow}</p>
            <h1>{provider.displayName}</h1>
            {detail.userName && (
              <p className="muted" style={{ overflowWrap: 'anywhere' }}>
                @{detail.userName}
              </p>
            )}
            <div className="profile-tags">
              {provider.genres.map((genre) => (
                <span className="card-tag" key={genre}>
                  {t.genreLabels[genre]}
                </span>
              ))}
            </div>
          </div>
          {canRequest || availability ? (
            <div className="profile-actions">
              {availability && (
                <a className="button-link" href="#availability">
                  {t.workspaceUi.availabilityTitle} <span aria-hidden="true">↓</span>
                </a>
              )}
              {canRequest && (
                <button className="button-link dark" onClick={onContact}>
                  {t.profileUi.contact}
                </button>
              )}
            </div>
          ) : null}
        </header>
      </div>
      <div className="profile-content-layout">
        <div className="profile-main">
          <nav className="profile-tabs" aria-label={t.profileUi.publicProfile}>
            {tabs.map((key) => (
              <button
                key={key}
                className={tab === key ? 'active' : ''}
                aria-pressed={tab === key}
                onClick={() => {
                  const next = new URLSearchParams(params);
                  if (key === 'works') next.delete('tab');
                  else next.set('tab', key);
                  setParams(next, { replace: true });
                }}
              >
                {t.profileUi[key]}
              </button>
            ))}
          </nav>
          {tab === 'works' ? <ProviderWorks type={provider.type} id={provider.id} /> : null}
          {tab === 'about' ? (
            <section className="profile-section">
              <h2>{t.profileUi.about}</h2>
              <p className="profile-biography">{provider.bio || t.profileUi.noBio}</p>
              <dl className="profile-facts">
                <div>
                  <dt>{t.profileUi.location}</dt>
                  <dd>{[provider.district, provider.city].filter(Boolean).join(', ') || '—'}</dd>
                </div>
                <div>
                  <dt>{t.profileUi.specialty}</dt>
                  <dd>{provider.genres.map((genre) => t.genreLabels[genre]).join(', ')}</dd>
                </div>
              </dl>
              {provider.styles.length ? (
                <div className="profile-tags">
                  {provider.styles.map((style) => (
                    <span key={style} className="card-tag">
                      {style}
                    </span>
                  ))}
                </div>
              ) : null}
            </section>
          ) : null}
          {tab === 'services' && serviceManager}
          {tab === 'services' && !serviceManager ? (
            <section className="profile-section">
              <h2>{t.profileUi.services}</h2>
              {services.length ? (
                services.map((service) => (
                  <article key={service.id} className="profile-package">
                    <div>
                      <span className="eyebrow">{t.genreLabels[service.genre]}</span>
                      <h3>
                        <Link to={servicePath(service.id)} state={serviceOrigin}>
                          {service.name}
                        </Link>
                      </h3>
                      <p>{service.description}</p>
                      <div className="package-details">
                        {service.billingUnit === 'hour' && (
                          <span>
                            {service.durationMinutes} {t.provider.minutes}
                          </span>
                        )}
                        <span>
                          {service.photoCount} {t.provider.photos}
                        </span>
                        <span>
                          {service.retouchedCount} {t.provider.retouched}
                        </span>
                      </div>
                    </div>
                    <div className="package-price">
                      <strong>
                        {currency(service.price)} /{' '}
                        {t.workspaceUi[`unit_${service.billingUnit ?? 'package'}`]}
                      </strong>
                      <div className="package-actions">
                        <Link
                          className="button-link"
                          to={servicePath(service.id)}
                          state={serviceOrigin}
                        >
                          {t.serviceUi.view}
                        </Link>
                        {canRequest ? (
                          <Action onClick={() => onBook(service)}>{t.provider.book}</Action>
                        ) : null}
                      </div>
                    </div>
                  </article>
                ))
              ) : (
                <p className="profile-empty">{t.profileUi.noServices}</p>
              )}
            </section>
          ) : null}
          {tab === 'reviews' ? (
            <section className="profile-section">
              <h2>{t.profileUi.reviews}</h2>
              {reviews.length ? (
                reviews.map((review) => (
                  <blockquote key={review.id} className="profile-review">
                    <span className="review-stars" aria-label={`${review.rating}/5`}>
                      {'★'.repeat(review.rating)}
                    </span>
                    <p>{review.comment}</p>
                    <cite>{review.authorName}</cite>
                    {canRequest ? <ReportButton targetType="review" targetId={review.id} /> : null}
                  </blockquote>
                ))
              ) : (
                <p className="profile-empty">{t.profileUi.noReviews}</p>
              )}
            </section>
          ) : null}
          {availability}
        </div>
        <aside className="profile-aside">
          <section className="profile-summary">
            <span className="eyebrow">{t.profileUi.about}</span>
            <p>{provider.bio || t.profileUi.noBio}</p>
            <dl>
              <div>
                <dt>{t.profileUi.albums}</dt>
                <dd>{portfolios.length}</dd>
              </div>
              <div>
                <dt>{t.profileUi.specialty}</dt>
                <dd>{provider.genres.length}</dd>
              </div>
              {provider.ratingAvg !== null ? (
                <div>
                  <dt>{t.profileUi.reviews}</dt>
                  <dd>
                    ★ {provider.ratingAvg.toFixed(1)} <small>({provider.reviewCount})</small>
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>
          <section className="profile-inquiry">
            <p className="eyebrow">{t.profileUi.services}</p>
            <h3>{provider.priceFrom !== null ? currency(provider.priceFrom) : t.contactPrice}</h3>
            <p>
              {services[0] ? (
                <Link to={servicePath(services[0].id)} state={serviceOrigin}>
                  {services[0].name}
                </Link>
              ) : (
                t.profileUi.noServices
              )}
            </p>
            {canRequest && services[0] ? (
              <Action onClick={() => onBook(services[0])}>{t.provider.book}</Action>
            ) : canRequest ? (
              <button className="button-link" onClick={onContact}>
                {t.profileUi.contact}
              </button>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}
