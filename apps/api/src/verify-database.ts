import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { loadEnv } from './config/env.js';
import { PgDatabase, type Transaction } from './repositories/database.js';
import {
  addProjectMember,
  answerInvitation,
  removeProjectMember,
} from './services/project-members.js';
import { findProject, insertProject, listProjects } from './repositories/projects.js';
import {
  createBooking,
  transition,
  assignPhotographer,
  createBrief,
  approveBrief,
  recordAttendance,
  proposeCancellation,
  decideCancellation,
  setCompletionHold,
  workspace,
} from './services/bookings.js';
import { approveProof, submitSelection, review, sendMessage } from './services/collaboration.js';
import {
  contact,
  listConversations,
  listMessages,
  persistMessage,
  readConversation,
} from './services/conversations.js';
import { confirmAction } from './services/ai-actions.js';
import { createProfile } from './services/providers.js';
import { claimForWork } from './repositories/ai-jobs.js';

const env = loadEnv();
const testDatabaseUrl = process.env.CLOUD_TEST_DATABASE_URL;
if (!testDatabaseUrl && (!env.DATABASE_URL || new URL(env.DATABASE_URL).hostname !== '127.0.0.1'))
  throw new Error('Set CLOUD_TEST_DATABASE_URL to a disposable Supabase Cloud database.');
if (testDatabaseUrl) {
  const target = new URL(testDatabaseUrl);
  const ref = process.env.CLOUD_TEST_PROJECT_REF;
  const correctProject =
    ref &&
    (target.hostname === `db.${ref}.supabase.co` ||
      (target.hostname.endsWith('.pooler.supabase.com') && target.username.endsWith(`.${ref}`)));
  if (!correctProject)
    throw new Error('CLOUD_TEST_PROJECT_REF must match the disposable Cloud database.');
}
const db = new PgDatabase(testDatabaseUrl || env.DATABASE_URL);
let checks = 0;
const actor = async (tx: Transaction, id: string) =>
  tx.execute("select set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub: id, role: 'authenticated' }),
  ]);
async function denied(tx: Transaction, fn: () => Promise<unknown>, expected?: string) {
  await tx.execute('savepoint rejection');
  let caught: unknown;
  try {
    await fn();
  } catch (error) {
    caught = error;
  }
  await tx.execute('rollback to savepoint rejection');
  await tx.execute('release savepoint rejection');
  assert.ok(caught, 'Expected operation to be rejected');
  if (expected)
    assert.ok(
      String((caught as Error).message).includes(expected),
      `${expected}: ${(caught as Error).message}`,
    );
  checks++;
}
try {
  // All fixtures and state changes are rolled back, preserving existing local work.
  await db
    .run(null, async (tx) => {
      const client = randomUUID(),
        manager = randomUUID(),
        photographer = randomUUID(),
        outsider = randomUUID();
      for (const [id, name] of [
        [client, 'client'],
        [manager, 'manager'],
        [photographer, 'photographer'],
        [outsider, 'outsider'],
      ]) {
        await tx.execute(
          'insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',
          [id, `${id}@frameroom.test`],
        );
        await createProfile(tx, id, {
          userName: `t_${id.replaceAll('-', '').slice(0, 20)}`,
          displayName: name,
        });
      }
      await actor(tx, client);
      const repeated = await createProfile(tx, client, {
        userName: 'ignored_retry_name',
        displayName: 'ignored',
      });
      assert.equal(repeated.created, false);
      assert.notEqual(repeated.data.userName, 'ignored_retry_name');
      checks++;
      const ph = await tx.one<{ id: string }>(
        "insert into photographers(user_id,display_name,genres) values($1,'Test photographer',array['portrait']::genre[]) returning id",
        [photographer],
      );
      await tx.execute('savepoint invites');
      const shared = await insertProject(tx, client, 'Invitation test', 'Private details');
      const invite = async () => {
        await actor(tx, client);
        await addProjectMember(tx, client, shared.id, { userId: photographer });
        return (
          await tx.one<{ id: string }>(
            'select id from private.project_invitations where project_id=$1 and response is null',
            [shared.id],
          )
        ).id;
      };
      const firstInvite = await invite();
      await denied(tx, invite, 'project_invite_unavailable');
      await actor(tx, outsider);
      await denied(
        tx,
        () => answerInvitation(tx, outsider, firstInvite, true),
        'project_not_found',
      );
      await actor(tx, photographer);
      await denied(tx, () => findProject(tx, shared.id), 'project_not_found');
      await tx.execute('set local role authenticated');
      assert.equal(
        (await tx.rows('select id from creative_projects where id=$1', [shared.id])).length,
        0,
      );
      await denied(tx, () =>
        tx.execute(
          "update private.project_invitations set response='accepted',responded_at=now() where id=$1",
          [firstInvite],
        ),
      );
      await tx.execute('reset role');
      await answerInvitation(tx, photographer, firstInvite, false);
      await denied(tx, () => findProject(tx, shared.id), 'project_not_found');
      const accepted = await invite();
      await actor(tx, photographer);
      await answerInvitation(tx, photographer, accepted, true);
      await denied(
        tx,
        () => answerInvitation(tx, photographer, accepted, true),
        'project_not_found',
      );
      const memberProject = await findProject(tx, shared.id);
      assert.ok(memberProject.groupId);
      await readConversation(tx, memberProject.groupId);
      await actor(tx, client);
      await removeProjectMember(tx, client, shared.id, photographer);
      await actor(tx, photographer);
      await denied(tx, () => readConversation(tx, memberProject.groupId!));
      await tx.execute('rollback to savepoint invites');
      checks++;
      const managerPh = await tx.one<{ id: string }>(
        "insert into photographers(user_id,display_name,genres) values($1,'Test manager',array['portrait']::genre[]) returning id",
        [manager],
      );
      const studio = await tx.one<{ id: string }>(
        "insert into studios(name,genres,created_by) values('Test studio',array['portrait']::genre[],$1) returning id",
        [manager],
      );
      await tx.execute(
        "insert into studio_members(studio_id,user_id,role) values($1,$2,'manager'),($1,$3,'photographer')",
        [studio.id, manager, photographer],
      );
      await tx.execute(
        "insert into studio_members(studio_id,user_id,role) values($1,$2,'manager')",
        [studio.id, outsider],
      );
      const { id: threadId } = await contact(tx, {
        clientId: client,
        studioId: studio.id,
        photographerId: null,
      });
      const inquiry = await persistMessage(tx, client, threadId, null, {
        text: 'Is Friday available?',
        storagePath: null,
        submissionId: randomUUID(),
      });
      for (const sender of [manager, outsider]) {
        await actor(tx, sender);
        const [thread] = await listConversations(tx, true);
        assert.equal(thread?.id, threadId);
        assert.equal(thread.canReplyAsStudio, true);
        assert.equal(thread.latestIncomingMessageId, inquiry.id);
        await persistMessage(tx, sender, threadId, null, {
          text: 'Friday is available.',
          storagePath: null,
          submissionId: randomUUID(),
        });
      }
      await actor(tx, client);
      const [clientThread] = await listConversations(tx, true);
      assert.equal(clientThread?.id, threadId);
      assert.equal(clientThread.canReplyAsStudio, false);
      const history = await listMessages(tx, threadId, null, 'direct');
      for (const sender of [manager, outsider]) {
        const reply = history.items.find((message) => message.senderId === sender);
        assert.ok(reply);
        assert.equal(reply.senderStudioId, studio.id);
        assert.equal(reply.senderName, 'Test studio');
        assert.equal(reply.senderAvatarPath, null);
      }
      const original = history.items.find((message) => message.id === inquiry.id);
      assert.ok(original);
      assert.equal(original.senderStudioId, null);
      assert.equal(original.senderName, 'client');
      checks++;
      await tx.execute('delete from studio_members where studio_id=$1 and user_id=$2', [
        studio.id,
        outsider,
      ]);
      for (const user of [photographer, outsider]) {
        await actor(tx, user);
        assert.deepEqual(await listConversations(tx, true), []);
        await denied(tx, () => readConversation(tx, threadId), 'not_found');
      }
      const resource = await tx.one<{ id: string }>(
        "insert into studio_resources(studio_id,name,type) values($1,'Test room','room') returning id",
        [studio.id],
      );
      const service = await tx.one<{ id: string }>(
        "insert into services(owner_type,studio_id,name,genre,duration_minutes,price) values('studio',$1,'Test shoot','portrait',120,1000) returning id",
        [studio.id],
      );
      await tx.execute('savepoint roster');
      await actor(tx, client);
      const team = await insertProject(tx, client, 'PRJ-03 roster', 'Unrelated agreements');
      const personal = async (provider: string) =>
        (
          await tx.one<{ id: string }>(
            "insert into services(owner_type,photographer_id,name,genre,duration_minutes,price) values('photographer',$1,'Personal shoot','portrait',120,1000) returning id",
            [provider],
          )
        ).id;
      const first = await personal(ph.id);
      const second = await personal(managerPh.id);
      const request = (serviceId: string, owner = client) =>
        createBooking(tx, owner, {
          serviceId,
          projectId: team.id,
          scheduledStart: '2036-11-11T03:00:00.000Z',
          addOnIds: [],
          note: '',
        });
      const invitationFor = async (userId: string) => {
        await actor(tx, client);
        await addProjectMember(tx, client, team.id, { userId });
        return (
          await tx.one<{ id: string }>(
            'select id from private.project_invitations where project_id=$1 and user_id=$2 and response is null',
            [team.id, userId],
          )
        ).id;
      };
      for (const person of [photographer, manager]) {
        const invitation = await invitationFor(person);
        await denied(tx, () => request(first), 'roster_pending');
        assert.equal((await findProject(tx, team.id)).rosterLockedAt, null);
        await actor(tx, person);
        await answerInvitation(tx, person, invitation, true);
        await denied(tx, () => request(first, person));
      }
      await actor(tx, client);
      await denied(
        tx,
        async () => {
          await request(first);
          throw new Error('simulated_brief_failure');
        },
        'simulated_brief_failure',
      );
      assert.equal((await findProject(tx, team.id)).rosterLockedAt, null);
      const firstBooking = await request(first);
      const locked = (await findProject(tx, team.id)).rosterLockedAt;
      assert.ok(locked);
      await denied(tx, () => invitationFor(outsider), 'roster_locked');
      await denied(
        tx,
        () =>
          tx.execute('insert into project_members(project_id,user_id) values($1,$2)', [
            team.id,
            outsider,
          ]),
        'roster_locked',
      );
      await denied(
        tx,
        () =>
          tx.execute('update creative_projects set roster_locked_at=null where id=$1', [team.id]),
        'roster_locked',
      );
      await denied(tx, () => request(service.id), 'roster_ineligible');
      await denied(tx, () => request(first), 'bookings_effective_photographer');
      const other = await request(second);
      assert.equal((await listProjects(tx)).filter((p) => p.id === team.id).length, 1);
      const detail = await findProject(tx, team.id);
      assert.equal(detail.roster?.length, 2);
      assert.equal(detail.projectBookings?.length, 2);
      await actor(tx, photographer);
      const scoped = await findProject(tx, team.id);
      assert.equal(scoped.bookingId, firstBooking.id);
      assert.deepEqual(
        scoped.projectBookings?.map((row) => row.id),
        [firstBooking.id],
      );
      assert.deepEqual(scoped.roster, []);
      await denied(tx, () => workspace(tx, other.id, photographer));
      await transition(tx, firstBooking.id, {
        to: 'rejected',
        version: firstBooking.version,
        reason: 'Unavailable',
        resourceIds: [],
      });
      await actor(tx, client);
      const repeat = await request(first);
      await transition(tx, repeat.id, {
        to: 'cancelled',
        version: repeat.version,
        reason: 'Change date',
        resourceIds: [],
      });
      assert.equal((await findProject(tx, team.id)).rosterLockedAt, locked);
      const last = await request(first);
      assert.equal((await findProject(tx, team.id)).projectBookings?.length, 4);
      await removeProjectMember(tx, client, team.id, photographer);
      await actor(tx, photographer);
      assert.equal((await workspace(tx, last.id, photographer)).booking.id, last.id);
      await actor(tx, client);
      await transition(tx, last.id, {
        to: 'cancelled',
        version: last.version,
        reason: 'Withdraw',
        resourceIds: [],
      });
      await denied(tx, () => request(first), 'roster_ineligible');
      await tx.execute('rollback to savepoint roster');
      checks++;
      await tx.execute('savepoint search');
      const tomorrow = "(now() at time zone 'Asia/Ho_Chi_Minh')::date+1";
      const matches = async (price: number, scheduled = true) =>
        (
          await tx.rows(
            `select id from public.match_provider_packages('portrait',$2,$2,${scheduled ? tomorrow : 'null'},${scheduled ? '9' : 'null'},null) where id=$1`,
            [studio.id, price],
          )
        ).length;
      await tx.execute(
        "insert into services(owner_type,studio_id,name,genre,duration_minutes,price) values('studio',$1,'Other','event',60,500)",
        [studio.id],
      );
      await tx.execute('update studios set availability_public=false where id=$1', [studio.id]);
      assert.equal(await matches(1000), 0);
      assert.equal(await matches(1000, false), 1);
      assert.equal(await matches(500, false), 0);
      await tx.execute('update studios set availability_public=true where id=$1', [studio.id]);
      await tx.execute('set local role anon');
      assert.equal(await matches(1000), 1);
      await tx.execute('reset role');
      // A 10am conflict for both crew members blocks a 9am two-hour shoot.
      await tx.execute(
        `insert into schedule_entries(photographer_id,during)
        select id,tstzrange((${tomorrow}+time '10:00') at time zone 'Asia/Ho_Chi_Minh',
          (${tomorrow}+time '10:30') at time zone 'Asia/Ho_Chi_Minh','[)')
        from photographers where id in ($1,$2)`,
        [ph.id, managerPh.id],
      );
      assert.equal(await matches(1000), 0);
      await tx.execute('update services set duration_minutes=60 where id=$1', [service.id]);
      assert.equal(await matches(1000), 1);
      await tx.execute('update services set is_active=false where id=$1', [service.id]);
      assert.equal(await matches(1000), 0);
      await tx.execute('rollback to savepoint search');
      checks++;
      const content = {
        title: 'Agreed portrait',
        concept: 'Natural light',
        shotList: ['Portrait'],
        lighting: ['Window'],
        checklist: ['Camera'],
        milestones: ['Shoot'],
      };
      const makeBooking = async () => {
        await actor(tx, client);
        const p = await insertProject(tx, client, 'Permission test', 'A natural portrait');
        const b = await createBooking(tx, client, {
          projectId: p.id,
          serviceId: service.id,
          scheduledStart: '2036-11-10T03:00:00.000Z',
          scheduledEnd: '2036-11-10T05:00:00.000Z',
          addOnIds: [],
          note: '',
        });
        const brief = await createBrief(tx, b.id, client, content);
        return { booking: b, brief };
      };
      const initial = await makeBooking();
      const competing = await makeBooking();
      let b = initial.booking;
      const confirm = (id: string, version: number) =>
        transition(tx, id, {
          to: 'confirmed',
          version,
          reason: '',
          resourceIds: [resource.id],
        });
      await actor(tx, outsider);
      await denied(tx, () => confirm(b.id, b.version), 'forbidden');
      await actor(tx, manager);
      await denied(tx, () => confirm(b.id, b.version), 'brief_required');
      await approveBrief(tx, b.id, initial.brief.id, manager);
      await approveBrief(tx, competing.booking.id, competing.brief.id, manager);
      await denied(tx, () => confirm(b.id, b.version), 'invalid_assignment');
      b = await assignPhotographer(tx, b.id, manager, {
        version: b.version,
        photographerId: ph.id,
      });
      const collision = await assignPhotographer(tx, competing.booking.id, manager, {
        version: competing.booking.version,
        photographerId: ph.id,
      });
      b = await confirm(b.id, b.version);
      assert.equal(b.status, 'confirmed');
      assert.equal(b.agreedBriefVersion, 1);
      checks++;
      await tx.execute('savepoint cancellation');
      await actor(tx, client);
      const withdraw = (reason: string) =>
        transition(tx, collision.id, {
          version: collision.version,
          to: 'cancelled',
          reason,
          resourceIds: [],
        });
      await denied(tx, () => withdraw(''), 'reason_required');
      assert.equal((await withdraw('Unable to attend')).status, 'cancelled');
      await proposeCancellation(tx, b.id, client, 'Schedule change');
      await denied(tx, () => decideCancellation(tx, b.id, client, true), 'counterparty_required');
      await actor(tx, manager);
      await decideCancellation(tx, b.id, manager, false);
      assert.equal((await workspace(tx, b.id, manager)).booking.status, 'confirmed');
      await proposeCancellation(tx, b.id, manager, 'Resource unavailable');
      await actor(tx, client);
      await decideCancellation(tx, b.id, client, true);
      assert.equal((await workspace(tx, b.id, client)).booking.status, 'cancelled');
      assert.equal(
        (await tx.rows('select id from schedule_entries where booking_id=$1', [b.id])).length,
        0,
      );
      checks++;
      await tx.execute('rollback to savepoint cancellation');
      await tx.execute('savepoint proposed_revision');
      await denied(tx, () => createBrief(tx, b.id, manager, content), 'forbidden');
      await actor(tx, client);
      const proposed = await createBrief(tx, b.id, client, {
        ...content,
        concept: 'A revised request',
      });
      assert.equal((await workspace(tx, b.id, client)).booking.agreedBriefVersion, 1);
      await actor(tx, photographer);
      await denied(tx, () => approveBrief(tx, b.id, proposed.id, photographer));
      await actor(tx, manager);
      await denied(tx, () => approveBrief(tx, b.id, initial.brief.id, manager), 'stale_brief');
      await approveBrief(tx, b.id, proposed.id, manager);
      assert.equal(
        (await workspace(tx, b.id, manager)).booking.agreedBriefVersion,
        proposed.version,
      );
      await tx.execute('rollback to savepoint proposed_revision');
      await denied(tx, () => confirm(collision.id, collision.version));
      assert.equal(
        (
          await tx.one<{ status: string }>('select status from bookings where id=$1', [
            collision.id,
          ])
        ).status,
        'pending',
      );
      assert.equal(
        (await tx.rows('select id from schedule_entries where booking_id=$1', [collision.id]))
          .length,
        0,
      );
      checks++;
      await actor(tx, outsider);
      await tx.execute('set local role authenticated');
      assert.equal((await tx.rows('select id from bookings where id=$1', [b.id])).length, 0);
      assert.equal(
        (await tx.rows('select id from creative_projects where id=$1', [b.projectId])).length,
        0,
      );
      await tx.execute('reset role');
      checks++;
      await actor(tx, client);
      await tx.execute('set local role authenticated');
      assert.equal((await tx.rows('select id from bookings where id=$1', [b.id])).length, 1);
      await denied(tx, () => tx.execute('update bookings set total_price=0 where id=$1', [b.id]));
      await tx.execute('reset role');
      checks++;
      await actor(tx, manager);
      await denied(
        tx,
        () =>
          tx.execute('delete from studio_members where studio_id=$1 and user_id=$2', [
            studio.id,
            photographer,
          ]),
        'active_assignment',
      );
      await denied(
        tx,
        () => {
          return tx
            .execute(
              "update studio_members set role='photographer' where studio_id=$1 and user_id=$2",
              [studio.id, manager],
            )
            .then(() => tx.execute('set constraints require_manager immediate'));
        },
        'last_manager',
      );
      b = await assignPhotographer(tx, b.id, manager, {
        version: b.version,
        photographerId: managerPh.id,
        reason: 'Permission verification replacement',
      });
      await actor(tx, photographer);
      const access = await tx.one<{ allowed: boolean }>(
        'select private.can_read_booking($1) as allowed',
        [b.id],
      );
      assert.equal(access.allowed, false);
      await tx.execute('set local role authenticated');
      assert.equal(
        (await tx.rows('select id from shoot_rooms where booking_id=$1', [b.id])).length,
        0,
      );
      await tx.execute('reset role');
      checks++;
      await actor(tx, client);
      const a = await tx.one<{ id: string }>(
        "insert into ai_actions(project_id,proposed_for,kind,explanation,payload,project_version,booking_version) select p.id,$2,'update_brief','Test',$3,p.version,b.version from creative_projects p join bookings b on b.project_id=p.id where b.id=$1 returning id",
        [b.id, client, JSON.stringify({ brief: content })],
      );
      await tx.execute('update creative_projects set version=version+1 where id=$1', [b.projectId]);
      await denied(tx, () => confirmAction(tx, client, a.id), 'stale_action');
      await actor(tx, manager);
      const originalSchedule = [b.scheduledStart, b.scheduledEnd];
      b = await transition(tx, b.id, {
        to: 'in_progress',
        version: b.version,
        reason: '',
        resourceIds: [],
      });
      assert.deepEqual([b.scheduledStart, b.scheduledEnd], originalSchedule);
      const gallery = await tx.one<{ id: string }>('select id from galleries where booking_id=$1', [
        b.id,
      ]);
      const image = await tx.one<{ id: string }>(
        'insert into gallery_images(gallery_id,storage_path,width,height) values($1,$2,200,200) returning id',
        [gallery.id, `${b.id}/${randomUUID()}.webp`],
      );
      // Publishing previews still requires the agreed start, even after early confirmation.
      await denied(
        tx,
        () =>
          transition(tx, b.id, { to: 'proofing', version: b.version, reason: '', resourceIds: [] }),
        'submission_too_early',
      );
      await tx.execute(
        `update bookings set scheduled_start=now()-interval '1 hour',
         scheduled_end=now()+interval '1 hour' where id=$1`,
        [b.id],
      );
      await tx.execute(
        `update schedule_entries e set during=tstzrange(b.scheduled_start,b.scheduled_end,'[)')
         from bookings b where b.id=$1 and e.booking_id=b.id`,
        [b.id],
      );
      b = await transition(tx, b.id, {
        to: 'proofing',
        version: b.version,
        reason: '',
        resourceIds: [],
      });
      await actor(tx, client);
      await submitSelection(tx, client, b.id, { imageIds: [image.id] });
      await actor(tx, manager);
      await tx.execute(
        "insert into deliveries(booking_id,storage_path,file_name,mime_type,selection_round) values($1,$2,'final.webp','image/webp',1)",
        [b.id, `${b.id}/${randomUUID()}.webp`],
      );
      const deliver = () =>
        transition(tx, b.id, { to: 'delivered', version: b.version, reason: '', resourceIds: [] });
      await denied(tx, deliver, 'selection_delivery_required');
      await actor(tx, client);
      await approveProof(tx, b.id, client);
      await actor(tx, manager);
      await recordAttendance(tx, b.id, manager, [managerPh.id]);
      b = await transition(tx, b.id, {
        to: 'delivered',
        version: b.version,
        reason: '',
        resourceIds: [],
      });
      assert.ok(b.completionDueAt);
      await denied(
        tx,
        () =>
          setCompletionHold(tx, b.id, {
            hold: true,
            version: b.version,
            reason: 'Provider cannot grant a hold',
          }),
        'forbidden',
      );
      await actor(tx, client);
      b = await transition(tx, b.id, {
        to: 'completed',
        version: b.version,
        reason: '',
        resourceIds: [],
      });
      await denied(
        tx,
        () =>
          createBooking(tx, client, {
            serviceId: service.id,
            projectId: b.projectId,
            scheduledStart: '2036-12-01T02:00:00Z',
            addOnIds: [],
            note: '',
          }),
        'bookings_effective_studio',
      );
      const finished = await workspace(tx, b.id, client);
      assert.ok(finished.previewSentAt && finished.finalSentAt);
      assert.equal(
        (
          await tx.rows(
            "select id from notifications where booking_id=$1 and event='bookingUpdated'",
            [b.id],
          )
        ).length,
        0,
      );
      await review(tx, client, b.id, { rating: 5, comment: 'Verified journey' });
      checks++;
      await denied(tx, () => review(tx, client, b.id, { rating: 1, comment: 'Duplicate' }));
      const room = await tx.one<{ id: string }>('select id from shoot_rooms where booking_id=$1', [
        b.id,
      ]);
      await denied(
        tx,
        () =>
          sendMessage(
            tx,
            client,
            room.id,
            { text: 'Should not send', storagePath: null },
            randomUUID(),
          ),
        'not_found',
      );
      const spent = await tx.one<{ total: number }>(
        "select coalesce(sum(greatest(reserved_usd,coalesce(actual_usd,0))),0)::float as total from ai_usage where created_at>=date_trunc('month',now())",
      );
      if (spent.total < 10) {
        await tx.execute("select frameroom_reserve_usage($1,'test','test',20,0,30)", [client]);
        await denied(
          tx,
          () => tx.execute("select frameroom_reserve_usage($1,'test','test',20,0,30)", [client]),
          'ai_budget_exhausted',
        );
      }
      const queued = await tx.one<{ id: string }>(
        "insert into ai_jobs(user_id,project_id,kind,input,request_key) values($1,$2,'concept','{}',$3) returning id",
        [client, b.projectId, randomUUID()],
      );
      assert.ok(await claimForWork(tx, queued.id));
      assert.equal(await claimForWork(tx, queued.id), null);
      assert.equal(
        (await tx.one<{ status: string }>('select status from ai_jobs where id=$1', [queued.id]))
          .status,
        'uncertain',
      );
      checks++;
      await tx.execute("update ai_jobs set status='succeeded' where id=$1", [queued.id]);
      assert.equal(await claimForWork(tx, queued.id), null);
      checks++;
      await actor(tx, outsider);
      await tx.execute('set local role authenticated');
      await denied(tx, () =>
        tx.execute("insert into user_roles(user_id,role) values($1,'system_admin')", [outsider]),
      );
      await tx.execute('reset role');
      await tx.execute('set constraints all immediate');
      throw new Error('ROLLBACK_VERIFIED_FIXTURES');
    })
    .catch((error) => {
      if ((error as Error).message !== 'ROLLBACK_VERIFIED_FIXTURES') throw error;
    });
  const setup = await db.run(null, async (tx) => {
    const client = await tx.one<{ id: string }>(
      "select id from profiles where user_name='demo_client'",
    );
    const manager = await tx.one<{ id: string }>(
      "select id from profiles where user_name='demo_minh'",
    );
    const photographer = await tx.one<{ id: string }>(
      "select p.id from photographers p join profiles u on u.id=p.user_id where u.user_name='demo_linh'",
    );
    const service = await tx.one<{ id: string; studioId: string }>(
      "select s.id,s.studio_id from services s join studios t on t.id=s.studio_id where t.name='Still Studio' and s.is_active limit 1",
    );
    await actor(tx, client.id);
    const ids = [];
    for (let i = 0; i < 2; i++) {
      const p = await insertProject(
        tx,
        client.id,
        'Concurrent verification fixture',
        'Temporary workflow verification',
      );
      const b = await createBooking(tx, client.id, {
        projectId: p.id,
        serviceId: service.id,
        scheduledStart: '2099-10-10T03:00:00.000Z',
        scheduledEnd: '2099-10-10T05:00:00.000Z',
        addOnIds: [],
        note: '',
      });
      const brief = await createBrief(tx, b.id, client.id, {
        title: 'Concurrent brief',
        concept: 'Conflict test',
        shotList: [],
        lighting: [],
        checklist: [],
        milestones: [],
      });
      await actor(tx, manager.id);
      await approveBrief(tx, b.id, brief.id, manager.id);
      const assigned = await assignPhotographer(tx, b.id, manager.id, {
        version: b.version,
        photographerId: photographer.id,
      });
      ids.push({ projectId: p.id, bookingId: b.id, version: assigned.version });
      await actor(tx, client.id);
    }
    return { ids, managerId: manager.id };
  });
  try {
    const outcomes = await Promise.allSettled(
      setup.ids.map((f) =>
        db.run(setup.managerId, (tx) =>
          transition(tx, f.bookingId, {
            to: 'confirmed',
            version: f.version,
            reason: '',
            resourceIds: [],
          }),
        ),
      ),
    );
    assert.equal(outcomes.filter((o) => o.status === 'fulfilled').length, 1);
    const rejected = outcomes.find((o) => o.status === 'rejected');
    assert.ok(
      rejected?.status === 'rejected' && (rejected.reason as { code: string }).code === '23P01',
    );
    checks++;
  } finally {
    // Delete only the exact synthetic records created immediately above.
    await db.run(null, async (tx) => {
      const bookings = setup.ids.map((f) => f.bookingId);
      await tx.execute(
        'delete from room_messages where room_id in(select id from shoot_rooms where booking_id=any($1::uuid[]))',
        [bookings],
      );
      await tx.execute('delete from shoot_rooms where booking_id=any($1::uuid[])', [bookings]);
      await tx.execute('delete from galleries where booking_id=any($1::uuid[])', [bookings]);
      await tx.execute('delete from schedule_entries where booking_id=any($1::uuid[])', [bookings]);
      await tx.execute('delete from booking_resources where booking_id=any($1::uuid[])', [
        bookings,
      ]);
      await tx.execute('delete from notifications where booking_id=any($1::uuid[])', [bookings]);
      await tx.execute('delete from private.booking_events where booking_id=any($1::uuid[])', [
        bookings,
      ]);
      await tx.execute('delete from brief_versions where booking_id=any($1::uuid[])', [bookings]);
      await tx.execute('delete from bookings where id=any($1::uuid[])', [bookings]);
      await tx.execute('delete from creative_projects where id=any($1::uuid[])', [
        setup.ids.map((f) => f.projectId),
      ]);
    });
  }
  process.stdout.write(
    `Passed ${checks} database workflow, RLS, role, conflict, stale-action and budget checks; fixtures rolled back.\n`,
  );
} finally {
  await db.close();
}
