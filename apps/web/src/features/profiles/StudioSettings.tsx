import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { profileInputSchema, studioInputSchema, type OwnPhotographer } from '@frameroom/shared';
import { patch, RequestError } from '../../lib/api';
import { useApi, useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import type { Studio } from '../../lib/types';
import { Action, Area, Field, Form, Modal, Feedback, QueryState } from '../../components/ui';
import { AvailabilitySetting } from '../booking/Availability';
import { GenreChoices } from '../catalog/GenreChoices';
import { ProvinceSelect } from '../catalog/ProvinceSelect';
import { StudioProfileHeader } from './StudioProfileHeader';
import { StudioMembership } from './StudioMembership';

export function StudioSettings({ studio }: { studio: Studio }) {
  const t = useStrings();
  return (
    <div className="studio-operations">
      <StudioProfileHeader studio={studio} />
      {studio.role === 'manager' ? (
        <>
          <StudioInformation studio={studio} />
          <AvailabilitySetting type="studio" id={studio.id} />
        </>
      ) : (
        <section className="panel">
          <h2>{t.studio.info}</h2>
          <p>{[studio.address, studio.district, studio.city].filter(Boolean).join(', ')}</p>
          {studio.contactEmail && (
            <a href={'mailto:' + studio.contactEmail}>{studio.contactEmail}</a>
          )}
        </section>
      )}
      <StudioMembership studio={studio} />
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
    address: studio.address ?? '',
    contactEmail: studio.contactEmail ?? '',
    genres: studio.genres as OwnPhotographer['genres'],
  };
  const [changes, setChanges] = useState<Partial<typeof current>>({});
  const form = { ...current, ...changes };
  const parsed = studioInputSchema.safeParse({
    ...form,
    contactEmail: form.contactEmail.trim() || null,
  });
  const dirty = Object.keys(changes).length > 0;
  const save = useTask(async () => {
    if (!parsed.success) return;
    await patch('/v1/studios/' + studio.id, parsed.data);
    await client.invalidateQueries({ queryKey: ['api'] });
    setChanges({});
  });
  const update = (delta: Partial<typeof current>) => {
    save.reset();
    setChanges({ ...changes, ...delta });
  };
  return (
    <section className="panel">
      <div className="row between wrap">
        <h2>{t.studio.info}</h2>
        <StudioUsername studio={studio} />
      </div>
      <Form
        onSubmit={() => {
          if (parsed.success && dirty && !save.isPending) save.mutate();
        }}
      >
        <fieldset disabled={save.isPending} className="studio-settings-fields">
          <Field
            label={t.studio.name}
            value={form.name}
            required
            onChange={(name) => update({ name })}
          />
          <Area
            label={t.studio.description}
            value={form.description}
            onChange={(description) => update({ description })}
          />
          <GenreChoices value={form.genres} onChange={(genres) => update({ genres })} />
          <div className="two-col">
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
        {dirty && !parsed.success && <p role="alert">{t.errors.invalid_input}</p>}
        <Feedback error={save.error} success={save.isSuccess ? t.saved : null} />
        <div className="row wrap">
          <Action type="submit" pending={save.isPending} disabled={!dirty || !parsed.success}>
            {t.save}
          </Action>
          <Action
            secondary
            disabled={!dirty || save.isPending}
            onClick={() => {
              save.reset();
              setChanges({});
            }}
          >
            {t.cancel}
          </Action>
        </div>
      </Form>
    </section>
  );
}

function StudioUsername({ studio }: { studio: Studio }) {
  const t = useStrings();
  const client = useQueryClient();
  const [value, setValue] = useState<string | null>(null);
  const parsed = profileInputSchema.shape.userName.safeParse(value);
  const [check, setCheck] = useState('');
  const candidate = parsed.data && parsed.data !== studio.userName ? parsed.data : '';
  useEffect(() => {
    const timer = setTimeout(() => setCheck(candidate), 300);
    return () => clearTimeout(timer);
  }, [candidate]);
  const lookup = useApi<{ available: boolean }>(
    `/v1/studios/${studio.id}/username-availability?userName=${check}`,
    Boolean(candidate && candidate === check),
  );
  const conflict = candidate === check && lookup.data?.available === false;
  const ready = Boolean(
    candidate && candidate === check && lookup.data?.available && !lookup.error,
  );
  const save = useTask(async (userName: string) => {
    await patch(`/v1/studios/${studio.id}`, { userName });
    await client.invalidateQueries({ queryKey: ['api'] });
    setValue(null);
  });
  return (
    <>
      <Action
        secondary
        onClick={() => {
          save.reset();
          setValue(studio.userName ?? '');
        }}
      >
        {t.workspaceUi.editStudioUsername}
      </Action>
      {value !== null && (
        <Modal
          title={t.workspaceUi.editStudioUsername}
          closeDisabled={save.isPending}
          onClose={() => setValue(null)}
        >
          <Form
            onSubmit={() => {
              if (parsed.success && ready && !save.isPending) save.mutate(parsed.data);
            }}
          >
            <Field
              label={t.workspaceUi.studioUsername}
              value={value}
              required
              disabled={save.isPending}
              onChange={(next) => {
                setValue(next);
                save.reset();
              }}
              description={t.profileUi.usernameHint}
              error={!parsed.success ? t.profileUi.usernameHint : undefined}
            />
            {parsed.success && (
              <p className="muted" style={{ overflowWrap: 'anywhere' }}>
                /providers/studio/{parsed.data}
              </p>
            )}
            {candidate && candidate === check && !save.isPending && (
              <>
                <QueryState query={lookup} />
                {conflict && <p role="alert">{t.errors.user_name_taken}</p>}
                {ready && !(save.error instanceof RequestError) && (
                  <p role="status">{t.studio.handleFree}</p>
                )}
              </>
            )}
            <Feedback error={save.error} />
            <Action type="submit" pending={save.isPending} disabled={!ready}>
              {t.save}
            </Action>
          </Form>
        </Modal>
      )}
    </>
  );
}
