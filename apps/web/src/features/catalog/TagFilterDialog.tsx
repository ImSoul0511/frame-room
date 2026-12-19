import { useId, useState } from 'react';
import { Modal, QueryState } from '../../components/ui';
import { useApi } from '../../lib/hooks';
import { useLanguage, useStrings } from '../../lib/i18n';
import type { Tag } from '../../lib/types';
import { isVisiblePhotoTag } from './photo-tags';

export function TagFilterDialog({
  selected: applied,
  onChange: apply,
}: {
  selected: string[];
  onChange: (tags: string[]) => void;
}) {
  const t = useStrings();
  const fieldId = useId();
  const { language } = useLanguage();
  const [open, setOpen] = useState(false);
  const [selected, onChange] = useState(applied);
  const [filter, setFilter] = useState('');
  const [expanded, setExpanded] = useState<string[]>([]);
  const normalize = (text: string) =>
    text
      .toLocaleLowerCase('vi')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replaceAll('đ', 'd')
      .trim();
  const tags = useApi<Tag[]>('/v1/tags', open, undefined, 300_000);
  const query = normalize(filter);
  const secondary = (tags.data ?? []).filter(
    (tag) =>
      tag.category !== 'genre' &&
      isVisiblePhotoTag(tag) &&
      normalize([tag.name, tag.nameVi, tag.slug, ...(tag.aliases ?? [])].join(' ')).includes(query),
  );
  const categories = [...new Set(secondary.map((tag) => tag.category || tag.kind))];
  const toggleCategory = (category: string) => {
    setExpanded((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category],
    );
  };
  return (
    <>
      <button
        type="button"
        className="tag-filter-trigger"
        aria-haspopup="dialog"
        aria-label={
          applied.length ? t.design.filterTags + ' · ' + applied.length : t.design.filterTags
        }
        title={t.design.filterTags}
        onClick={() => {
          onChange(applied);
          setFilter('');
          setExpanded([]);
          setOpen(true);
        }}
      >
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        >
          <path d="M3 7h5m4 0h9M3 17h11m4 0h3" />
          <circle cx="10" cy="7" r="2" />
          <circle cx="16" cy="17" r="2" />
        </svg>
        <span>{t.design.filterTags}</span>
        {applied.length ? ' ' + applied.length : ''}
      </button>
      {open && (
        <Modal title={t.design.filterTags} onClose={() => setOpen(false)}>
          <div className="tag-filter-search">
            <p id={fieldId + '-summary'} className="muted" role="status">
              {t.site.allTags} ({selected.length}/10)
            </p>
            <div className="native-field">
              <label htmlFor={fieldId}>{t.design.searchTags}</label>
              <input
                id={fieldId}
                aria-describedby={fieldId + '-summary'}
                type="search"
                placeholder={t.design.searchTags}
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.preventDefault();
                }}
              />
            </div>
          </div>
          <div className="tag-filter-content">
            <button
              type="button"
              className={!selected.length ? 'chip selected' : 'chip'}
              aria-pressed={!selected.length}
              onClick={() => onChange([])}
            >
              {t.all}
            </button>
            <div className="tag-filter-groups">
              {categories.map((category) => {
                const groupTags = secondary.filter(
                  (tag) => (tag.category || tag.kind) === category,
                );
                const selectedCount = groupTags.filter((tag) => selected.includes(tag.slug)).length;
                const isOpen = Boolean(query) || expanded.includes(category);
                const panelId = `${fieldId}-group-${category}`;
                return (
                  <section className="tag-filter-group" key={category} data-open={isOpen}>
                    <button
                      type="button"
                      className="tag-filter-group-toggle"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggleCategory(category)}
                    >
                      <span className="tag-filter-caret" aria-hidden="true">
                        ▸
                      </span>
                      <span className="tag-filter-group-label">
                        {t.design.tagCategories[category as keyof typeof t.design.tagCategories] ??
                          category}
                      </span>
                      <span className="tag-filter-group-count">({selectedCount})</span>
                    </button>
                    {isOpen && (
                      <div id={panelId} className="genre-chips tag-filter-group-panel">
                        {groupTags.map((tag) => (
                          <button
                            type="button"
                            key={tag.id}
                            className={selected.includes(tag.slug) ? 'chip selected' : 'chip'}
                            aria-pressed={selected.includes(tag.slug)}
                            disabled={selected.length >= 10 && !selected.includes(tag.slug)}
                            onClick={() =>
                              onChange(
                                selected.includes(tag.slug)
                                  ? selected.filter((slug) => slug !== tag.slug)
                                  : [...selected, tag.slug],
                              )
                            }
                          >
                            {language === 'vi' ? tag.nameVi || tag.name : tag.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
            {tags.isSuccess && !secondary.length && <p role="status">{t.explore.noResults}</p>}
            <QueryState query={tags} />
          </div>
          <button
            type="button"
            className="button-link dark"
            onClick={() => {
              setOpen(false);
              apply(selected);
            }}
          >
            {t.discovery.apply}
          </button>
        </Modal>
      )}
    </>
  );
}
