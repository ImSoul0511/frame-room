import { useState } from 'react';
import { discoveryDays, discoveryHours, validDiscoveryTime } from '@frameroom/shared';
import { MoneyField } from '../../components/MoneyField';
import { Select } from '../../components/ui';
import { useLanguage, useStrings } from '../../lib/i18n';

const keys = ['priceMin', 'priceMax', 'ratingMin', 'availableDate', 'availableHour'] as const;
export function usePackageFilters(params: URLSearchParams) {
  const t = useStrings();
  const applied = Object.fromEntries(keys.map((k) => [k, params.get(k) ?? '']));
  const [draft, setDraft] = useState(applied);
  const change = (key: (typeof keys)[number]) => (value: string) =>
    setDraft((prev) => ({ ...prev, [key]: value }));
  const error = (d: typeof draft) =>
    [d.priceMin, d.priceMax].some(
      (price) => price && (!/^\d+$/.test(price) || Number(price) > 2147483647),
    ) ||
    (d.priceMin && d.priceMax && Number(d.priceMin) > Number(d.priceMax))
      ? t.workspaceUi.invalidRange
      : !validDiscoveryTime(d.availableDate, d.availableHour)
        ? t.workspaceUi.invalidSlot
        : '';
  const write = (target: URLSearchParams, source: typeof draft) => {
    for (const key of keys) {
      if (source[key]) target.set(key, source[key]);
      else target.delete(key);
    }
  };
  return {
    draft,
    applied,
    change,
    error: error(draft),
    invalid: error(applied),
    write,
    reset: () => setDraft(applied),
    clear: (target: URLSearchParams) => {
      write(target, {});
      setDraft(Object.fromEntries(keys.map((k) => [k, ''])));
    },
  };
}

export function PackageFilters({ filters }: { filters: ReturnType<typeof usePackageFilters> }) {
  const t = useStrings();
  const { language } = useLanguage();
  const { draft, change, error } = filters;
  const formatter = new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
  return (
    <>
      <MoneyField
        label={t.workspaceUi.minPrice}
        value={draft.priceMin}
        onChange={change('priceMin')}
      />
      <MoneyField
        label={t.workspaceUi.maxPrice}
        value={draft.priceMax}
        onChange={change('priceMax')}
      />
      <Select
        label={t.workspaceUi.minRating}
        value={draft.ratingMin}
        onChange={change('ratingMin')}
      >
        <option value="">{t.all}</option>
        {[1, 2, 3, 4, 5].map((n) => (
          <option key={n} value={n}>
            {n} ★
          </option>
        ))}
      </Select>
      <Select
        label={t.workspaceUi.availableDate}
        value={draft.availableDate}
        onChange={change('availableDate')}
      >
        <option value="">{t.all}</option>
        {discoveryDays().map((day) => (
          <option key={day} disabled={!validDiscoveryTime(day)} value={day}>
            {formatter.format(new Date(day + 'T12:00:00+07:00'))}
          </option>
        ))}
      </Select>
      <Select
        label={t.workspaceUi.availableTime}
        value={draft.availableHour}
        onChange={change('availableHour')}
      >
        <option value="">{t.all}</option>
        {discoveryHours.map((hour) => (
          <option key={hour} value={hour} disabled={!validDiscoveryTime(draft.availableDate, hour)}>
            {hour}:00
          </option>
        ))}
      </Select>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
