import type { Transaction } from '../repositories/database.js';
import { requireCondition } from '../lib/errors.js';
import { booking } from './access.js';
import { bookingEvent } from './booking-event.js';

// Match resolutions by report ID, not by event order. A later report must
// never be resolved by a stale admin tab.
const unresolved = `from private.booking_events e where e.event='issue_opened'
  and not exists(select 1 from private.booking_events r where r.booking_id=e.booking_id
    and r.event='issue_resolved' and r.details->>'issueId'=e.id::text)`;

export async function reportIssue(tx: Transaction, id: string, actor: string, reason: string) {
  const b = await booking(tx, id, true);
  requireCondition(
    ['confirmed', 'in_progress', 'proofing', 'delivered'].includes(b.status) &&
      Date.parse(b.scheduledStart) <= Date.now(),
    422,
    'invalid_transition',
  );
  requireCondition(b.clientId === actor || b.status !== 'delivered');
  const existing = await tx.optional(
    `select e.id ${unresolved} and e.booking_id=$1 and e.actor_id=$2`,
    [id, actor],
  );
  requireCondition(!existing, 409, 'issue_pending');
  await bookingEvent(tx, id, actor, 'issue_opened', { reason, status: b.status });
  return { open: true };
}

export async function listIssues(tx: Transaction, page: number) {
  const rows = await tx.rows(
    `select i.id,i.booking_id,i.created_at,i.details->>'reason' as reason,
    i.actor_id=b.client_id as by_client,b.status,b.service_name,b.scheduled_start,b.version,
    b.completion_due_at,b.completion_hold_at,b.completion_remaining_ms
    from (select e.* ${unresolved}) i join bookings b on b.id=i.booking_id
    order by b.completion_due_at nulls last,i.created_at,i.id limit 51 offset $1`,
    [(page - 1) * 50],
  );
  return { items: rows.slice(0, 50), hasNext: rows.length > 50 };
}

export async function resolveIssue(
  tx: Transaction,
  id: string,
  actor: string,
  input: { issueId: string; version: number; cancel: boolean; reason: string },
) {
  const b = await tx.one<{ version: number; status: string }>(
    'select version,status from bookings where id=$1 for update',
    [id],
  );
  requireCondition(b.version === input.version, 409, 'stale_version');
  const issue = await tx.optional(`select e.id ${unresolved} and e.booking_id=$1 and e.id=$2`, [
    id,
    input.issueId,
  ]);
  requireCondition(issue, 409, 'stale_version');
  if (input.cancel) {
    requireCondition(
      ['confirmed', 'in_progress', 'proofing'].includes(b.status),
      422,
      'invalid_transition',
    );
    await tx.execute('delete from schedule_entries where booking_id=$1', [id]);
    await tx.execute("update shoot_rooms set status='closed' where booking_id=$1", [id]);
    await tx.execute(
      "update booking_cancellations set status='expired',decided_at=now() where booking_id=$1 and status='proposed'",
      [id],
    );
    await tx.execute("update bookings set status='cancelled',version=version+1 where id=$1", [id]);
  }
  await bookingEvent(
    tx,
    id,
    actor,
    'issue_resolved',
    input,
    input.cancel ? undefined : 'bookingUpdated',
  );
  return { open: false };
}
