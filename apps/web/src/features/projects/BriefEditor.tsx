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
import { proposedQuantityTerms } from './brief-quantity';
import { currency } from '../../lib/api';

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
  references?: ReactNode | ((paths: string[], onChange: (paths: string[]) => void) => ReactNode);
}) {
  const t = useStrings();
  const [value, setValue] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const [invalidPaths, setInvalidPaths] = useState<string[]>([]);
  const scope = value.requirements;
  const quantityAllowed = Boolean(
    booking &&
    proposedQuantityTerms(booking, initial.requirements?.quantity ?? booking.quantity ?? 1),
  );
  const end =
    booking && scope
      ? bookingSchedule(booking, Date.parse(scope.scheduledStart ?? ''), scope.quantity).end
      : NaN;
  return (
    <Form
      className={booking && !scheduleOnly ? 'brief-edit-form' : undefined}
      onSubmit={() => {
        if (
          quantityAllowed &&
          booking &&
          scope &&
          !proposedQuantityTerms(booking, scope.quantity ?? booking.quantity ?? 1)
        ) {
          setInvalid(true);
          setInvalidPaths(['requirements.quantity']);
          return;
        }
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
        setInvalidPaths(
          result.success ? [] : result.error.issues.map((issue) => issue.path.join('.')),
        );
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
            error={invalidPaths.includes('title') ? t.errors.invalid_input : undefined}
          />
          <Area
            label={t.project.concept}
            value={value.concept}
            onChange={(concept) => setValue({ ...value, concept })}
            error={invalidPaths.includes('concept') ? t.errors.invalid_input : undefined}
          />
        </>
      ) : (
        !scheduleOnly && (
          <Area
            label={t.project.concept}
            value={value.concept}
            onChange={(concept) => setValue({ ...value, concept })}
            error={invalidPaths.includes('concept') ? t.errors.invalid_input : undefined}
          />
        )
      )}
      <section className="brief-logistics">
        {booking && !scheduleOnly && <h3>{t.site.scopeSection}</h3>}
        {booking && scope ? (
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
            booking={booking}
            quantityAllowed={quantityAllowed}
            invalidPaths={invalidPaths}
            onChange={(requirements) => setValue({ ...value, requirements })}
          />
        ) : null}
      </section>
      {!scheduleOnly && (
        <section className="brief-creative">
          <h3>
            {t.site.shotPlan} <small>{t.project.onePerLine}</small>
          </h3>
          {(['shotList', 'lighting', 'checklist'] as const).map((key) => (
            <Area
              key={key}
              label={t.project[key]}
              value={value[key].join('\n')}
              onChange={(text) => setValue({ ...value, [key]: text.split('\n') })}
              error={
                invalidPaths.some((path) => path === key || path.startsWith(`${key}.`))
                  ? t.errors.invalid_input
                  : undefined
              }
            />
          ))}
          {typeof references === 'function'
            ? scope &&
              references(scope.referencePaths, (referencePaths) =>
                setValue((current) => ({
                  ...current,
                  requirements: { ...current.requirements!, referencePaths },
                })),
              )
            : references}
        </section>
      )}
      <footer>
        <Feedback error={error ?? (invalid ? new Error(t.errors.invalid_input) : null)} />
        <Action type="submit" pending={pending}>
          {scheduleOnly
            ? t.workspaceUi.proposeShootTime
            : editInvitation
              ? t.booking.saveInvitation
              : t.project.applyPlan}
        </Action>
      </footer>
    </Form>
  );
}

type Scope = NonNullable<BriefContent['requirements']>;
function ScopeFields({
  value,
  onChange,
  booking,
  invalidPaths,
  quantityAllowed,
}: {
  value: Scope;
  onChange: (value: Scope) => void;
  booking?: Workspace['booking'];
  invalidPaths: string[];
  quantityAllowed: boolean;
}) {
  const t = useStrings();
  const calculated =
    booking && quantityAllowed
      ? proposedQuantityTerms(booking, value.quantity ?? booking.quantity ?? 1)
      : null;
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
              error={
                invalidPaths.includes('requirements.location') ? t.errors.invalid_input : undefined
              }
            />
          </>
        )}
        {booking && (
          <>
            <Select
              label={t.workspaceUi.locationType}
              value={value.locationType ?? 'studio'}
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
              error={
                invalidPaths.includes('requirements.location') ? t.errors.invalid_input : undefined
              }
            />
          </>
        )}
        <NumberField
          label={t.workspaceUi.people}
          required
          value={value.people}
          min={1}
          onChange={(number) => change('people', number)}
          error={invalidPaths.includes('requirements.people') ? t.errors.invalid_input : undefined}
        />
        {booking && quantityAllowed && (
          <NumberField
            label={t.workspaceUi.quantity}
            value={value.quantity ?? booking.quantity ?? 1}
            min={1}
            max={1000}
            required
            onChange={(quantity) => change('quantity', quantity)}
            error={
              invalidPaths.includes('requirements.quantity') ? t.errors.invalid_input : undefined
            }
          />
        )}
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
      <Area
        label={t.workspaceUi.crew}
        value={value.crew}
        onChange={(crew) => change('crew', crew)}
        error={invalidPaths.includes('requirements.crew') ? t.errors.invalid_input : undefined}
      />
      {booking && (
        <dl className="brief-fixed-terms">
          <div>
            <dt>{t.workspaceUi.genre}</dt>
            <dd>{t.genreLabels[value.genre as keyof typeof t.genreLabels] ?? value.genre}</dd>
          </div>
          <div>
            <dt>{t.workspaceUi.photos}</dt>
            <dd>{calculated?.photoCount ?? value.photoCount}</dd>
          </div>
          <div>
            <dt>{t.workspaceUi.retouched}</dt>
            <dd>{calculated?.retouchedCount ?? value.retouchedCount}</dd>
          </div>
          <div>
            <dt>{t.workspaceUi.revisions}</dt>
            <dd>{value.revisionLimit}</dd>
          </div>
          <div>
            <dt>{t.workspaceUi.budget}</dt>
            <dd>{currency(calculated?.budget ?? value.budget)}</dd>
          </div>
        </dl>
      )}
      <Area
        label={booking ? t.workspaceUi.deliveryNote : t.workspaceUi.notes}
        value={value.notes}
        onChange={(notes) => change('notes', notes)}
        error={invalidPaths.includes('requirements.notes') ? t.errors.invalid_input : undefined}
      />
    </>
  );
}
