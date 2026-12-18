import { Area, Field, GenreSelect } from '../../components/ui';
import { useStrings } from '../../lib/i18n';
import type { Portfolio } from '../../lib/types';

export type AlbumInfo = Pick<Portfolio, 'title' | 'description' | 'genre'>;

export function AlbumFields({
  value,
  onChange,
}: {
  value: AlbumInfo;
  onChange: (value: AlbumInfo) => void;
}) {
  const t = useStrings();
  return (
    <>
      <Field
        label={t.portfolio.name}
        value={value.title}
        required
        onChange={(title) => onChange({ ...value, title })}
        error={value.title.trim().length > 120 ? t.errors.invalid_input : undefined}
      />
      <GenreSelect value={value.genre} onChange={(genre) => onChange({ ...value, genre })} />
      <Area
        label={t.portfolio.description}
        value={value.description}
        onChange={(description) => onChange({ ...value, description })}
        error={value.description.trim().length > 2000 ? t.errors.invalid_input : undefined}
      />
    </>
  );
}
