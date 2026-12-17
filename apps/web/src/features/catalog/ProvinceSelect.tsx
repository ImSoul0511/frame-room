import { Select } from '../../components/ui';
import { findVietnamLocality, vietnamLocalities } from '@frameroom/shared';
import { useLanguage, useStrings } from '../../lib/i18n';

export function ProvinceSelect({
  value,
  onChange,
  required = false,
}: {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const t = useStrings();
  const { language } = useLanguage();
  const canonical = findVietnamLocality(value)?.name;
  return (
    <Select
      label={t.curation.city}
      value={canonical ?? ''}
      onChange={onChange}
      required={required}
      searchPlaceholder={t.curation.cityPlaceholder}
      emptySearchText={t.explore.noResults}
    >
      <option value="">{required ? t.curation.cityPlaceholder : t.all}</option>
      {vietnamLocalities.map(({ name, english }) => (
        <option key={name} value={name}>
          {language === 'vi' ? name : english}
        </option>
      ))}
    </Select>
  );
}
