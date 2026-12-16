import { useState } from 'react';
import { genres, type Service } from '@frameroom/shared';
import { Action, Feedback, QueryState, Select } from '../../components/ui';
import { patch } from '../../lib/api';
import { useApi, useTask } from '../../lib/hooks';
import { useLanguage, useStrings } from '../../lib/i18n';
import { shootDateKey, SHOOT_TIME_ZONE } from './booking-schedule';

type ProviderType = 'photographer' | 'studio';
export type AvailableSlot = {
  start: string;
  end: string;
  available: boolean;
  availablePhotographers: number;
  genre?: Service['genre'];
};
const endpoint = (type: ProviderType, id: string) =>
  `/v1/${type === 'photographer' ? 'photographers' : 'studios'}/${id}`;

export function AvailabilitySetting({ type, id }: { type: ProviderType; id: string }) {
  const t = useStrings();
  const path = `${endpoint(type, id)}/availability-setting`;
  const setting = useApi<{ availabilityPublic: boolean }>(path);
  const update = useTask((enabled: boolean) => patch(path, { availabilityPublic: enabled }));
  return (
    <section className="panel">
      <h2>{t.workspaceUi.publicCalendar}</h2>
      <p>{t.workspaceUi.publicCalendarHelp}</p>
      <QueryState query={setting} />
      {setting.data && (
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={setting.data.availabilityPublic}
            disabled={update.isPending}
            onChange={(event) => update.mutate(event.target.checked)}
          />
          {t.workspaceUi.publicCalendar}
        </label>
      )}
      <Feedback error={update.error} />
    </section>
  );
}

export function Availability({
  type,
  id,
  studioGenres,
  onAsk,
}: {
  type: ProviderType;
  id: string;
  studioGenres?: readonly Service['genre'][];
  onAsk?: (slot?: AvailableSlot) => void;
}) {
  const t = useStrings();
  const { language } = useLanguage();
  const options = studioGenres?.length ? studioGenres : genres;
  const [selectedGenre, setGenre] = useState<Service['genre']>();
  const genre =
    type === 'studio' ? (options.find((item) => item === selectedGenre) ?? options[0]) : undefined;
  const queryString = genre ? `?genre=${encodeURIComponent(genre)}` : '';
  const query = useApi<{ availabilityPublic: boolean; slots: AvailableSlot[] }>(
    `${endpoint(type, id)}/availability${queryString}`,
  );
  const timeZone = SHOOT_TIME_ZONE;
  const date = new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
    timeZone,
  });
  const time = new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  });
  const days = new Map<string, AvailableSlot[]>();
  for (const slot of query.data?.slots ?? []) {
    const day = shootDateKey(new Date(slot.start));
    const slots = days.get(day);
    if (slots) slots.push(slot);
    else days.set(day, [slot]);
  }
  return (
    <section id="availability" className="profile-section" tabIndex={-1}>
      <h2>{t.workspaceUi.availabilityTitle}</h2>
      {genre && query.data?.availabilityPublic !== false ? (
        <Select
          label={t.workspaceUi.genre}
          value={genre}
          onChange={(value) => setGenre(options.find((item) => item === value))}
        >
          {options.map((item) => (
            <option key={item} value={item}>
              {t.genreLabels[item]}
            </option>
          ))}
        </Select>
      ) : null}
      <QueryState query={query} />
      {query.data?.availabilityPublic === false && (
        <>
          <p className="muted">
            {type === 'photographer'
              ? t.workspaceUi.photographerCalendarPrivate
              : t.workspaceUi.studioCalendarPrivate}
          </p>
          {onAsk && (
            <Action secondary onClick={() => onAsk()}>
              {t.workspaceUi.privateCalendar}
            </Action>
          )}
        </>
      )}
      {query.data?.availabilityPublic && (
        <>
          <p className="muted">UTC+7</p>
          {[...days].map(([day, slots]) => (
            <section key={day} className="availability-day">
              <h3>{date.format(new Date(slots[0].start))}</h3>
              <ul className="availability-slots">
                {slots.map((slot) => (
                  <li
                    key={slot.start}
                    className="availability-slot"
                    data-available={slot.available}
                  >
                    <strong>
                      {time.format(new Date(slot.start))}–{time.format(new Date(slot.end))}
                    </strong>
                    <span>
                      {type === 'studio' && slot.availablePhotographers !== undefined
                        ? slot.availablePhotographers === 1
                          ? t.workspaceUi.onePhotographerFree
                          : t.workspaceUi.photographersFree.replace(
                              '{count}',
                              String(slot.availablePhotographers),
                            )
                        : slot.available
                          ? t.workspaceUi.slotAvailable
                          : t.workspaceUi.photographerSlotBusy}
                    </span>
                    {slot.available && onAsk ? (
                      <Action secondary onClick={() => onAsk({ ...slot, genre })}>
                        {t.workspaceUi.askAboutSlot}
                      </Action>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </section>
  );
}
