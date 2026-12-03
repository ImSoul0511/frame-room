import { useState } from 'react';
import { Action, DateField, Feedback, Field, Form } from '../../components/ui';
import { dateTime, patch, post } from '../../lib/api';
import { useTask } from '../../lib/hooks';
import { useStrings } from '../../lib/i18n';
import { isOptimisticId } from '../../lib/optimistic-cache';
import type { Milestone, Workspace } from '../../lib/types';
import { SHOOT_TIME_ZONE } from './booking-schedule';
import { shootTime } from './booking-time';

export function BookingMilestones({
  room,
  milestones,
  canManage,
}: {
  room: NonNullable<Workspace['room']>;
  milestones: Milestone[];
  canManage: boolean;
}) {
  const t = useStrings();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const path = `/v1/shoot-rooms/${room.id}/milestones`;
  const closed = room.status === 'closed';
  const create = useTask(async () => {
    await post(path, { title, dueAt: due ? new Date(shootTime(due)).toISOString() : null });
    setTitle('');
    setDue('');
  });
  const update = useTask(({ id, done }: { id: string; done: boolean }) =>
    patch(`${path}/${id}`, { status: done ? 'done' : 'todo' }),
  );
  return (
    <details className="panel booking-milestones">
      <summary>{t.booking.milestones}</summary>
      {milestones.map((milestone) => (
        <label className="checkbox-row" key={milestone.id}>
          <input
            type="checkbox"
            checked={milestone.status === 'done'}
            disabled={!canManage || closed || update.isPending || isOptimisticId(milestone.id)}
            onChange={(event) => update.mutate({ id: milestone.id, done: event.target.checked })}
          />
          <span>
            {milestone.title}
            {milestone.dueAt ? (
              <small>{dateTime(milestone.dueAt, undefined, SHOOT_TIME_ZONE)}</small>
            ) : null}
          </span>
        </label>
      ))}
      {canManage && !closed ? (
        <Form onSubmit={() => create.mutate()}>
          <Field label={t.booking.newMilestone} value={title} onChange={setTitle} />
          <DateField label={t.booking.due} value={due} onChange={setDue} required={false} />
          <Action type="submit" pending={create.isPending} disabled={!title.trim()}>
            {t.booking.newMilestone}
          </Action>
        </Form>
      ) : null}
      <Feedback error={create.error ?? update.error} />
    </details>
  );
}
