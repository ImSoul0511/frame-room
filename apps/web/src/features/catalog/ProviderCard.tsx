import { coverAspectRatio, coverFrameStyle } from './cover-frame';
import { authorPhotos } from './photo-links';
import { UserAvatar } from '../../components/UserAvatar';
import { useVisible } from './use-visible';
import { useState, type CSSProperties } from 'react';
import { Popover } from '@astryxdesign/core/Popover';
import { MediaCard } from './MediaCard';
import { profileImageUrl } from '../../lib/api';
import { Link, useSearchParams } from 'react-router-dom';
import type { Provider } from '@frameroom/shared';
import { useApi } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { currency } from '../../lib/format';
import type { ProviderDetail } from '../../lib/types';
import { QueryState } from '../../components/ui';

export function ProviderCard({
  provider,
  inlineProfile = false,
  prioritizeCover = false,
}: {
  provider: Provider & {
    coverUrl?: string | null;
    coverPath?: string | null;
    avatarPath?: string | null;
    userName?: string | null;
  };
  inlineProfile?: boolean;
  prioritizeCover?: boolean;
}) {
  const t = useStrings();
  const [params] = useSearchParams();
  const plural = provider.type === 'studio' ? 'studios' : 'photographers';
  const { ref, visible } = useVisible<HTMLElement>(inlineProfile ? '160px 0px' : undefined);
  const detail = useApi<ProviderDetail>(
    `/v1/${plural}/${provider.id}`,
    visible && !inlineProfile,
    undefined,
    60_000,
  );
  const portfolios = detail.data?.portfolios ?? [];
  const featured = portfolios.find((portfolio) => portfolio.coverUrl) ?? portfolios[0];
  const [failedCover, setFailedCover] = useState<string>();
  const [legacyCoverUrl, setLegacyCoverUrl] = useState<string>();
  const coverPath = provider.coverPath ?? detail.data?.coverPath;
  const albumCover = provider.coverUrl ?? featured?.coverUrl;
  const coverUrl = profileImageUrl('profile-covers', coverPath);
  const profileCover = coverUrl && coverUrl !== failedCover ? coverUrl : undefined;
  const legacyCover = inlineProfile && profileCover && profileCover === legacyCoverUrl;
  const coverStyle = inlineProfile
    ? ({
        ...coverFrameStyle,
        ...(legacyCover && { '--directory-cover-image': `url(${JSON.stringify(profileCover)})` }),
      } as CSSProperties)
    : profileCover
      ? coverFrameStyle
      : undefined;
  const project = params.get('project');
  const userName = provider.userName ?? detail.data?.userName;
  const location = [provider.district, provider.city].filter(Boolean).join(', ');
  const destination = `/providers/${provider.type}/${encodeURIComponent(userName ?? provider.id)}${project ? `?project=${encodeURIComponent(project)}` : ''}`;
  const tags = [
    ...provider.genres.map((genre) => ({
      key: 'genre-' + genre,
      label: t.genreLabels[genre],
      to: authorPhotos(provider.type, provider.id, project, { genre }),
    })),
    ...(inlineProfile ? provider.styles : provider.styles.slice(0, 3)).map((style) => ({
      key: 'style-' + style,
      label: style,
      to: '/explore?' + new URLSearchParams({ q: style, ...(project ? { project } : {}) }),
    })),
  ];
  const tagLink = ({ key, label, to }: (typeof tags)[number]) => (
    <Link className="card-tag" key={key} to={to} title={label}>
      <span>{label}</span>
    </Link>
  );
  const extraTags = inlineProfile ? tags.slice(2) : [];
  const profileLink = (
    <Link
      className={inlineProfile ? 'directory-profile-action' : 'text-button emphasis-link'}
      to={destination}
    >
      {t.discovery.viewProfile}
    </Link>
  );
  return (
    <article
      className={`directory-card directory-card-${provider.type}`}
      ref={ref}
      data-provider-id={provider.id}
    >
      <div
        style={coverStyle}
        data-custom-cover={Boolean(profileCover)}
        data-legacy-cover={legacyCover ? true : undefined}
        className="directory-featured"
        aria-label={t.curation.recentWork}
        onLoadCapture={(event) => {
          if (!inlineProfile || !profileCover || !(event.target instanceof HTMLImageElement))
            return;
          const { naturalWidth, naturalHeight } = event.target;
          if (Math.abs(naturalWidth - naturalHeight * coverAspectRatio) > 1)
            setLegacyCoverUrl(profileCover);
        }}
      >
        {profileCover || albumCover ? (
          <MediaCard
            portfolio={{ id: provider.id, title: provider.displayName }}
            image={profileCover ?? albumCover}
            description={profileCover ? undefined : featured?.description}
            destination={destination}
            onImageError={profileCover ? setFailedCover : undefined}
            deferImage={inlineProfile && !prioritizeCover && !visible}
            prioritizeImage={prioritizeCover}
          />
        ) : (
          <Link to={destination} className="directory-no-photo" aria-label={provider.displayName}>
            <p>{!inlineProfile && detail.isPending ? t.pending : t.curation.noWork}</p>
          </Link>
        )}
      </div>
      <div className="directory-card-copy">
        <div className="directory-identity">
          <UserAvatar
            className="directory-monogram"
            name={provider.displayName}
            avatarPath={provider.avatarPath ?? detail.data?.avatarPath}
          />
          <div className="directory-identity-text">
            <p className="eyebrow">
              {provider.type === 'studio' ? t.curation.studios : t.curation.photographers}
            </p>
            <h2>
              <Link to={destination} title={provider.displayName}>
                {provider.displayName}
              </Link>
            </h2>
            {userName && (
              <small className="muted directory-username" title={'@' + userName}>
                @{userName}
              </small>
            )}
          </div>
        </div>
        {location ? (
          <p className="directory-location">
            <svg
              width="16"
              height="18"
              viewBox="0 0 16 20"
              fill="none"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path d="M14 7c0 5-6 11-6 11S2 12 2 7a6 6 0 1 1 12 0Z" />
              <circle cx="8" cy="7" r="2" />
            </svg>
            <span title={location}>{location}</span>
          </p>
        ) : null}
        {provider.bio ? (
          <p className="directory-bio" title={provider.bio}>
            {provider.bio}
          </p>
        ) : null}
        {(tags.length > 0 || !inlineProfile) && (
          <div className="provider-tags">
            {(inlineProfile ? tags.slice(0, 2) : tags).map(tagLink)}
            {extraTags.length > 0 && (
              <Popover
                label={t.discovery.moreCategories}
                content={<div className="directory-extra-tags">{extraTags.map(tagLink)}</div>}
              >
                <button type="button" className="card-tag" aria-label={t.discovery.moreCategories}>
                  +{extraTags.length}
                </button>
              </Popover>
            )}
          </div>
        )}
        <div
          className={`directory-card-footer${inlineProfile ? ' directory-card-footer-inline' : ''}`}
        >
          <div className="directory-card-facts">
            {provider.priceFrom !== null ? (
              <span>
                {t.curation.from} <strong>{currency(provider.priceFrom)}</strong>
              </span>
            ) : (
              <span>{t.contactPrice}</span>
            )}
            {provider.ratingAvg !== null && provider.reviewCount > 0 ? (
              <span className="directory-card-rating">
                ☆ {provider.ratingAvg.toFixed(1)}
                {!inlineProfile && ` · ${provider.reviewCount} ${t.curation.reviews}`}
              </span>
            ) : null}
          </div>
          {inlineProfile && profileLink}
        </div>
        {!inlineProfile && detail.isError ? <QueryState query={detail} /> : null}
        {!inlineProfile && profileLink}
      </div>
    </article>
  );
}
