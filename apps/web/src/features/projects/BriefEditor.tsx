import { useState, type ReactNode } from 'react';
import { MoneyField } from '../../components/MoneyField';
import { bookingSchedule, briefContentSchema, type BriefContent } from '@frameroom/shared';
import { shootLocalDateTime } from '../booking/booking-time';
import type { Workspace } from '../../lib/types';
import {
  Action,
  Area,
  DateField,
  Feedback,
  Field,
  Form,
  GenreSelect,
  NumberField,
  Select,
} from '../../components/ui';
import { useStrings } from '../../lib/i18n';

export function BriefEditor({
  initial,
  onSave,
  pending = false,
  error,
  booking,
  scheduleOnly = false,
  editInvitation = false,
  references,
}: {
  initial: BriefContent;
  onSave: (value: BriefContent) => void;
  pending?: boolean;
  error?: Error | null;
  booking?: Workspace['booking'];
  scheduleOnly?: boolean;
  editInvitation?: boolean;
  references?: ReactNode;
}) {
  const t = useStrings();
  const [value, setValue] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const scope = value.requirements;
  const end =
    booking && scope
      ? bookingSchedule(booking, Date.parse(scope.scheduledStart ?? ''), scope.quantity).end
      : NaN;
  return (
    <Form
      onSubmit={() => {
        const result = briefContentSchema.safeParse(
          booking && scope
            ? {
                ...value,
                requirements: {
                  ...scope,
                  scheduledEnd: Number.isFinite(end) ? new Date(end).toISOString() : undefined,
                },
              }
            : value,
        );
        setInvalid(!result.success);
        if (result.success) onSave(result.data);
      }}
    >
      {!booking ? (
        <>
          <Field
            label={t.project.name}
            value={value.title}
            onChange={(title) => setValue({ ...value, title })}
            required
          />
          <Area
            label={t.project.concept}
            value={value.concept}
            onChange={(concept) => setValue({ ...value, concept })}
          />
        </>
      ) : null}
      {booking && scope && (scheduleOnly || editInvitation) ? (
        <div className="two-col">
          <DateField
            label={t.booking.start}
            value={shootLocalDateTime(Date.parse(scope.scheduledStart ?? ''))}
            onChange={(date) =>
              setValue({
                ...value,
                requirements: {
                  ...scope,
                  scheduledStart: date ? new Date(`${date}+07:00`).toISOString() : undefined,
                },
              })
            }
          />
          <DateField label={t.booking.end} value={shootLocalDateTime(end)} />
        </div>
      ) : null}
      {!scheduleOnly && value.requirements ? (
        <ScopeFields
          value={value.requirements}
          booking={Boolean(booking)}
          onChange={(requirements) => setValue({ ...value, requirements })}
        />
      ) : null}
      {(!booking ? (['shotList', 'lighting', 'checklist'] as const) : []).map((key) => (
        <Area
          key={key}
          label={`${t.project[key]} · ${t.project.onePerLine}`}
          value={value[key].join('\n')}
          onChange={(text) => setValue({ ...value, [key]: text.split('\n') })}
        />
      ))}
      {references}
      <Feedback error={error ?? (invalid ? new Error(t.errors.invalid_input) : null)} />
      <Action type="submit" pending={pending}>
        {scheduleOnly
          ? t.workspaceUi.proposeShootTime
          : editInvitation
            ? t.booking.saveInvitation
            : t.project.applyPlan}
      </Action>
    </Form>
  );
}

type Scope = NonNullable<BriefContent['requirements']>;
function ScopeFields({
  value,
  onChange,
  booking,
}: {
  value: Scope;
  onChange: (value: Scope) => void;
  booking: boolean;
}) {
  const t = useStrings();
  const change = <Key extends keyof Scope>(key: Key, next: Scope[Key]) =>
    onChange({ ...value, [key]: next });
  const local = (iso?: string) => {
    if (!iso) return '';
    const time = new Date(iso);
    return new Date(time.getTime() + (booking ? 7 * 60 : -time.getTimezoneOffset()) * 60000)
      .toISOString()
      .slice(0, 16);
  };
  const iso = (date: string) =>
    date ? new Date(booking ? `${date}+07:00` : date).toISOString() : undefined;
  return (
    <>
      <div className="two-col">
        {!booking && (
          <>
            <GenreSelect
              value={value.genre}
              onChange={(genre) => change('genre', genre as Scope['genre'])}
            />
            <Select
              label={t.workspaceUi.locationType}
              value={value.locationType ?? ''}
              onChange={(location) => change('locationType', location as Scope['locationType'])}
            >
              <option value="outdoor">{t.workspaceUi.outdoor}</option>
              <option value="indoor">{t.workspaceUi.indoor}</option>
              <option value="studio">{t.workspaceUi.studioLocation}</option>
            </Select>
            <Field
              label={t.workspaceUi.location}
              value={value.location}
              onChange={(location) => change('location', location)}
            />
          </>
        )}
        <NumberField
          label={t.workspaceUi.people}
          required
          value={value.people}
          min={1}
          onChange={(number) => change('people', number)}
        />
        {!booking && (
          <>
            <DateField
              label={t.booking.start}
              value={local(value.scheduledStart)}
              required={false}
              onChange={(date) => change('scheduledStart', iso(date))}
            />
            <DateField
              label={t.booking.end}
              value={local(value.scheduledEnd)}
              required={false}
              onChange={(date) => change('scheduledEnd', iso(date))}
            />
            <NumberField
              label={t.workspaceUi.photos}
              required
              value={value.photoCount}
              onChange={(number) => change('photoCount', number)}
            />
            <NumberField
              label={t.workspaceUi.retouched}
              required
              value={value.retouchedCount}
              onChange={(number) => change('retouchedCount', number)}
            />
            <NumberField
              label={t.workspaceUi.revisions}
              required
              value={value.revisionLimit}
              onChange={(number) => change('revisionLimit', number)}
            />
            <MoneyField
              label={t.workspaceUi.budget}
              required
              value={value.budget}
              onChange={(digits) => change('budget', Number(digits))}
            />
          </>
        )}
      </div>
      {!booking && (
        <Area
          label={t.workspaceUi.crew}
          value={value.crew}
          onChange={(crew) => change('crew', crew)}
        />
      )}
      <Area
        label={booking ? t.workspaceUi.deliveryNote : t.workspaceUi.notes}
        value={value.notes}
        onChange={(notes) => change('notes', notes)}
      />
    </>
  );
}
