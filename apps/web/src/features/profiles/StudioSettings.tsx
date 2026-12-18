import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { profileInputSchema, studioInputSchema, type OwnPhotographer } from '@frameroom/shared';
import { patch, RequestError } from '../../lib/api';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Studio } from '../../lib/types';
import { Action, Area, Field, Form, Feedback, QueryState } from '../../components/ui';
import { AvailabilitySetting } from '../booking/Availability';
import { GenreChoices } from '../catalog/GenreChoices';
import { ProvinceSelect } from '../catalog/ProvinceSelect';
import { StudioProfileHeader } from './StudioProfileHeader';
import { StudioMembership } from './StudioMembership';
import './settings.css';

export function StudioSettings({ studio }: { studio: Studio }) {
  const t = useStrings();
  const manager = studio.role === 'manager';
  return (
    <div className="settings-page">
      <header className="settings-heading">
        <div>
          <h1>{t.workspaceUi.settings}</h1>
          <p className="muted">{studio.name}</p>
        </div>
        <Link
          target="_blank"
          rel="noopener noreferrer"
          className="settings-button"
          to={`/providers/studio/${encodeURIComponent(studio.userName ?? studio.id)}`}
        >
          {t.studio.preview}
        </Link>
      </header>
      <section className="panel">
        <h2>{t.studio.info}</h2>
        <StudioProfileHeader studio={studio} />
        {manager ? (
          <StudioInformation studio={studio} />
        ) : (
          <div className="settings-studio-details">
            {studio.userName && <p className="muted">@{studio.userName}</p>}
            {studio.description && <p>{studio.description}</p>}
            {studio.genres?.length ? (
              <ul className="provider-tags" role="list">
                {studio.genres.map((genre) => (
                  <li key={genre} className="card-tag">
                    {t.genreLabels[genre as keyof typeof t.genreLabels] ?? genre}
                  </li>
                ))}
              </ul>
            ) : null}
            <p>{[studio.address, studio.district, studio.city].filter(Boolean).join(', ')}</p>
            {studio.contactEmail && (
              <a href={'mailto:' + studio.contactEmail}>{studio.contactEmail}</a>
            )}
          </div>
        )}
      </section>
      <div className="settings-secondary">
        {manager && <AvailabilitySetting type="studio" id={studio.id} />}
        <StudioMembership studio={studio} />
      </div>
    </div>
  );
}

function StudioInformation({ studio }: { studio: Studio }) {
  const t = useStrings();
  const client = useQueryClient();
  const current = {
    name: studio.name,
    description: studio.description,
    city: studio.city,
    district: studio.district ?? '',
    address: studio.address,
    contactEmail: studio.contactEmail ?? '',
    genres: studio.genres as OwnPhotographer['genres'],
  };
  const [changes, setChanges] = useState<Partial<typeof current>>({});
  const [draftUsername, setUsername] = useState<string>();
  const form = { ...current, ...changes };
  const username = draftUsername ?? studio.userName ?? '';
  const parsedUsername = profileInputSchema.shape.userName.safeParse(username);
  const usernameChanged = username.trim().toLowerCase() !== (studio.userName ?? '');
  const candidate = usernameChanged && parsedUsername.success ? parsedUsername.data : '';
  const [checked, setChecked] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setChecked(candidate), 300);
    return () => clearTimeout(timer);
  }, [candidate]);

  const path = `/v1/studios/${studio.id}`;
  const checking = Boolean(candidate && checked === candidate);
  const lookup = useApi<{ available: boolean }>(
    `${path}/username-availability?userName=${encodeURIComponent(checked)}`,
    checking,
  );
  const available = checking && lookup.isSuccess && lookup.data.available;
  const detailsChanged = (Object.keys(changes) as (keyof typeof current)[]).some(
    (field) => JSON.stringify(form[field]) !== JSON.stringify(current[field]),
  );
  const details = studioInputSchema.safeParse({
    ...form,
    contactEmail: form.contactEmail.trim() || null,
    ...(candidate ? { userName: candidate } : {}),
  });
  const dirty = detailsChanged || usernameChanged;
  const save = useTask(
    async (input: ReturnType<typeof studioInputSchema.parse> | { userName: string }) => {
      await patch(path, input);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['api'] }),
        client.invalidateQueries({ queryKey: ['account-suggestions'] }),
      ]);
      setChanges({});
      setUsername(undefined);
    },
  );
  const taken = save.error instanceof RequestError && save.error.reason === 'user_name_taken';
  const ready =
    dirty && (!detailsChanged || details.success) && (!usernameChanged || (available && !taken));
  const update = (delta: Partial<typeof current>) => {
    save.reset();
    setChanges((previous) => ({ ...previous, ...delta }));
  };
  const usernameError =
    usernameChanged && !parsedUsername.success
      ? t.profileUi.usernameHint
      : taken || (checking && lookup.data?.available === false)
        ? t.errors.user_name_taken
        : undefined;

  return (
    <Form
      noValidate
      onSubmit={() => {
        if (!ready || save.isPending) return;
        if (detailsChanged && details.success) save.mutate(details.data);
        else if (candidate) save.mutate({ userName: candidate });
      }}
    >
      <fieldset disabled={save.isPending} className="settings-fields">
        <div className="settings-names">
          <Field
            label={t.studio.name}
            value={form.name}
            required
            disabled={save.isPending}
            onChange={(name) => update({ name })}
          />
          <Field
            label={t.workspaceUi.studioUsername}
            description={t.profileUi.usernameHint}
            value={username}
            autoComplete="off"
            required={Boolean(studio.userName)}
            disabled={save.isPending}
            onChange={(value) => {
              setUsername(value);
              save.reset();
            }}
            error={usernameError}
          />
          {checking && !save.isPending && (
            <>
              <QueryState query={lookup} />
              {available && !taken && (
                <p className="settings-availability-note" role="status">
                  {t.studio.handleFree}
                </p>
              )}
            </>
          )}
        </div>
        <Area
          label={t.studio.description}
          value={form.description}
          onChange={(description) => update({ description })}
        />
        <GenreChoices value={form.genres} onChange={(genres) => update({ genres })} />
        <div className="settings-field-pair">
          <ProvinceSelect value={form.city} onChange={(city) => update({ city })} required />
          <Field
            label={t.district}
            value={form.district}
            onChange={(district) => update({ district })}
          />
          <Field
            label={t.workspaceUi.address}
            value={form.address}
            required
            onChange={(address) => update({ address })}
          />
          <Field
            label={t.workspaceUi.contactInfo}
            type="email"
            value={form.contactEmail}
            onChange={(contactEmail) => update({ contactEmail })}
          />
        </div>
      </fieldset>
      {detailsChanged && !details.success && <p role="alert">{t.errors.invalid_input}</p>}
      <Feedback error={taken ? null : save.error} success={save.isSuccess ? t.saved : null} />
      <div className="profile-update-action">
        <Action type="submit" pending={save.isPending} disabled={!ready}>
          {t.save}
        </Action>
        {dirty && (
          <Action
            secondary
            disabled={save.isPending}
            onClick={() => {
              save.reset();
              setChanges({});
              setUsername(undefined);
            }}
          >
            {t.cancel}
          </Action>
        )}
      </div>
    </Form>
  );
}
