// Run with node apps/api/test/project-roster-races.mjs and PostgreSQL 15+ binaries
// on PATH or in PG_BIN. Always create a throwaway cluster, never use DATABASE_URL.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import pg from 'pg';

const probe = createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const port = probe.address().port;
probe.close();
await once(probe, 'close');
const dir = mkdtempSync(join(tmpdir(), 'frameroom-roster-'));
const data = join(dir, 'data');
const user = 'roster_owner',
  password = randomBytes(24).toString('hex');
const run = (program, ...args) =>
  execFileSync(join(process.env.PG_BIN ?? '', program), ['-D', data, ...args], {
    windowsHide: true,
    stdio: 'ignore',
    timeout: 60000,
  });
const connect = () =>
  new pg.Client({ host: '127.0.0.1', port, user, password, database: 'postgres', ssl: false });
const a = connect(),
  b = connect();
const migration = (path) =>
  readFileSync(new URL('../../../supabase/' + path, import.meta.url), 'utf8');
const owner = randomUUID(),
  legacy = randomUUID(),
  project = randomUUID(),
  first = randomUUID(),
  second = randomUUID(),
  third = randomUUID(),
  invite = randomUUID();
const book = (client, id, provider) =>
  client.query(
    'insert into bookings (id,project_id,client_id,photographer_id) values(gen_random_uuid(),$1,$2,$3)',
    [id, owner, provider],
  );
const add = (project) =>
  b.query('insert into private.project_invitations values(gen_random_uuid(),$1,$2,null)', [
    project,
    third,
  ]);
const member = (project) =>
  b.query('insert into project_members(project_id,user_id) values($1,$2)', [project, third]);

// Require an actual wait on session A, not just two promises in the same tick.
async function race(start, expected) {
  const result = start().then(
    () => null,
    (error) => error,
  );
  for (let attempt = 0; attempt < 150; attempt++) {
    if (
      (
        await a.query('select pg_backend_pid() = any(pg_blocking_pids($1)) as waiting', [
          b.processID,
        ])
      ).rows[0].waiting
    ) {
      await a.query('commit');
      const error = await result;
      if (expected) assert.match(error?.message ?? '', expected);
      else assert.equal(error, null);
      return;
    }
    await pause(10);
  }
  throw new Error('Expected session B to wait for session A');
}

async function verify() {
  await a.connect();
  await b.connect();
  await b.query("set lock_timeout='6s'");
  await a.query(`
 create role anon;create role authenticated;create role service_role;create schema private;
 create table creative_projects(id uuid primary key,owner_id uuid,deleted_at timestamptz);
 create table photographers(id uuid primary key,user_id uuid unique);
 create table studios(id uuid primary key);
 create table project_members(project_id uuid references creative_projects,user_id uuid,created_at timestamptz default now(),primary key(project_id,user_id));
 create table private.project_invitations(id uuid primary key,project_id uuid references creative_projects,user_id uuid,response text);
 create table bookings(id uuid primary key,project_id uuid not null unique references creative_projects,client_id uuid,status text default 'pending',photographer_id uuid,studio_id uuid,created_at timestamptz default now());
 `);
  await a.query('insert into creative_projects values($1,$3,null),($2,$3,null)', [
    project,
    legacy,
    owner,
  ]);
  await a.query('insert into photographers values($1,$1),($2,$2),($3,$3)', [first, second, third]);
  await book(a, legacy, first);
  await a.query("update bookings set status='cancelled',created_at=now()-interval '1 day'");
  await a.query('insert into project_members(project_id,user_id) values($1,$2)', [legacy, second]);
  await a.query('insert into private.project_invitations values($1,$2,$3,null)', [
    invite,
    legacy,
    third,
  ]);
  const before = (await a.query('select * from bookings')).rows;
  assert.deepEqual(
    (await a.query(migration('audits/project-roster.sql'))).rows.map((r) => r.finding),
    ['direct_provider_without_membership', 'joined_after_booking', 'unresolved_invitation'],
  );
  await a.query('begin;' + migration('migrations/20261218000400_project_roster.sql') + ';commit');
  assert.deepEqual((await a.query('select * from bookings')).rows, before);
  assert.deepEqual((await a.query('select user_id from project_members')).rows, [
    { user_id: second },
  ]);
  assert.equal(
    (
      await a.query(
        'select roster_locked_at=created_at as preserved from creative_projects p join bookings b on b.project_id=p.id',
      )
    ).rows[0].preserved,
    true,
  );
  assert.equal((await a.query('select * from private.project_roster')).rowCount, 2);
  await assert.rejects(
    a.query("update private.project_invitations set response='accepted'"),
    /roster_locked/,
  );
  await a.query("update private.project_invitations set response='revoked'");
  await a.query('begin');
  await a.query('insert into private.project_invitations values(gen_random_uuid(),$1,$2,null)', [
    project,
    second,
  ]);
  await race(() => book(b, project, first), /roster_pending/);
  await a.query('begin');
  await a.query("update private.project_invitations set response='accepted' where project_id=$1", [
    project,
  ]);
  await a.query('insert into project_members(project_id,user_id) values($1,$2)', [project, second]);
  await race(() => book(b, project, first));
  await a.query('begin');
  await book(a, project, second);
  await race(() => book(b, project, second), /bookings_effective_photographer/);
  await a.query('begin');
  await a.query('delete from project_members where project_id=$1', [project]);
  await a.query(
    "update bookings set status='cancelled' where project_id=$1 and photographer_id=$2",
    [project, second],
  );
  await race(() => book(b, project, second), /roster_ineligible/);
  for (const mutation of [add, member, (id) => book(b, id, third)]) {
    const fresh = randomUUID();
    await a.query('insert into creative_projects values($1,$2,null)', [fresh, owner]);
    await a.query('begin');
    await book(a, fresh, first);
    await race(
      () => mutation(fresh),
      mutation === add || mutation === member ? /roster_locked/ : /roster_ineligible/,
    );
  }
  process.stdout.write('Legacy backfill and seven two-session roster checks passed\n');
  await verifyShootConfirmation();
  await verifyCompletionHold();
}

// Load the production completion functions into the same throwaway cluster.
// The minimal auth fixtures distinguish the admin, participant and worker calls.
async function verifyCompletionHold() {
  await a.query(`
    create or replace function auth.uid() returns uuid language sql as $$
      select nullif(current_setting('fixture.actor',true),'')::uuid
    $$;
    create function private.is_admin() returns boolean language sql as $$
      select coalesce(current_setting('fixture.admin',true)='yes',false)
    $$;
    create function public.uuid_generate_v7() returns uuid language sql as $$ select gen_random_uuid() $$;
    create table profiles(id uuid primary key);
    create table shoot_rooms(id uuid primary key, booking_id uuid, status text);
    create table room_messages(room_id uuid, sender_id uuid, text text, type text);
    alter table bookings add column version int default 1;
    ${migration('migrations/20261120000100_booking_completion.sql')}
  `);
  const { id } = (
    await a.query("select id from bookings where status='pending' order by id limit 1")
  ).rows[0];
  await a.query('insert into profiles values($1)', [owner]);
  await a.query("select set_config('fixture.actor',$1,false)", [owner]);
  await a.query("insert into shoot_rooms values(gen_random_uuid(),$1,'open')", [id]);
  for (const status of ['confirmed', 'in_progress', 'proofing', 'delivered'])
    await a.query('update bookings set status=$2 where id=$1', [id, status]);
  const events = async () =>
    (
      await a.query(
        `select event,reason,remaining_ms,round(extract(epoch from due_at-occurred_at)*1000)::int as duration
      from private.booking_completion_events where booking_id=$1 order by occurred_at`,
        [id],
      )
    ).rows;
  assert.equal((await events())[0].duration, 604800000);
  const change = (hold, version) =>
    a.query("select * from public.frameroom_set_completion_hold($1,$2,$3,'  reviewed  ')", [
      id,
      hold,
      version,
    ]);
  await assert.rejects(change(true, 1), /forbidden/);
  await a.query("set fixture.admin='yes'");
  const held = (await change(true, 1)).rows[0];
  assert.equal(held.completion_due_at, null);
  assert.ok(held.completion_remaining_ms > 0);
  const worker = async () =>
    (await b.query('select public.frameroom_complete_due_bookings() as n')).rows[0].n;
  assert.equal(await worker(), 0);
  await assert.rejects(change(false, 1), /stale_version/);
  await change(false, held.version);
  const log = await events();
  assert.deepEqual(
    log.map((row) => row.event),
    ['started', 'held', 'resumed'],
  );
  assert.equal(log[1].reason, 'reviewed');
  assert.equal(log[2].duration, held.completion_remaining_ms);
  assert.equal(await worker(), 0);
  await a.query("update bookings set completion_due_at=now()-interval '1 second' where id=$1", [
    id,
  ]);
  assert.equal(await worker(), 1);
  assert.equal(await worker(), 0);
  assert.equal((await events()).at(-1).event, 'auto_completed');
  assert.equal(
    (await a.query('select status from shoot_rooms where booking_id=$1', [id])).rows[0].status,
    'closed',
  );
  process.stdout.write(
    '168-hour deadline, hold, resume and one-time automatic completion passed\n',
  );
}

// Exercise the actual trigger against a disposable table. No application credentials.
async function verifyShootConfirmation() {
  await a.query(`
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select gen_random_uuid() $$;
    create temporary table shoot_windows (
      id int primary key, status text default 'confirmed',
      scheduled_start timestamptz, scheduled_end timestamptz, quantity int, agreed_brief_version int
    );
    insert into shoot_windows(id,scheduled_start,scheduled_end) values
      (1, now()+interval '1 hour', now()+interval '2 hours'),
      (2, now()-interval '1 hour', now()+interval '1 hour'),
      (3, now()-interval '3 hours', now()-interval '1 hour'),
      (4, now()-interval '27 hours', now()-interval '25 hours');
    ${migration('migrations/20261218000500_early_shoot_completion.sql')}
    ${migration('migrations/20261218000600_unrestricted_shoot_confirmation.sql')}
    create trigger verify_window before update on shoot_windows
      for each row execute function private.guard_booking_production();
  `);
  const finish = (id) => a.query("update shoot_windows set status='in_progress' where id=$1", [id]);
  const dates = 'select id,scheduled_start,scheduled_end from shoot_windows order by id';
  const before = (await a.query(dates)).rows;
  await finish(1);
  await assert.rejects(
    a.query('update shoot_windows set quantity=2 where id=2'),
    /booking_started/,
  );
  await assert.rejects(
    a.query("update shoot_windows set status='cancelled' where id=2"),
    /booking_started/,
  );
  await finish(2);
  await finish(3);
  await finish(4);
  assert.deepEqual((await a.query(dates)).rows, before);
  assert.deepEqual(
    (await a.query('select id from shoot_windows where status=$1 order by id', ['in_progress']))
      .rows,
    [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }],
  );
  // Run the real expiry job against isolated tables, then restore the roster fixtures.
  await assert.rejects(a.query('select public.frameroom_update_booking_schedule()'), /forbidden/);
  await a.query(`
    begin;
    create or replace function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    alter table public.bookings rename to roster_bookings;
    create table public.bookings(id int primary key,status text,scheduled_start timestamptz,
      scheduled_end timestamptz,version int default 1,client_id uuid,photographer_id uuid,
      studio_id uuid,service_snapshot jsonb,quantity int,agreed_brief_version int);
    create trigger guard_booking_production before update on public.bookings
      for each row execute function private.guard_booking_production();
    create table public.schedule_entries(booking_id int);
    create table public.shoot_rooms(id int,booking_id int,status text);
    create table public.room_messages(room_id int,text text,type text);
    create table private.booking_events(booking_id int,event text,details jsonb);
    create table public.booking_cancellations(booking_id int,status text,decided_at timestamptz);
    create table public.galleries(booking_id int,status text,round int);
    create table public.notifications(recipient_id uuid, booking_id int,event text,due_at timestamptz,
      unique(booking_id,recipient_id,event,due_at));
    create table public.studio_members(user_id uuid,studio_id uuid,role text);
    create table public.booking_team(photographer_id uuid, booking_id int);
    insert into public.bookings(id,status,scheduled_start,scheduled_end,client_id)
      select id,case when id=3 then 'pending' else 'confirmed' end,scheduled_start,scheduled_end,gen_random_uuid()
      from shoot_windows;
    insert into public.shoot_rooms select id,id,'open' from public.bookings;
    insert into public.schedule_entries select id from public.bookings;
    select public.frameroom_update_booking_schedule();
    select public.frameroom_update_booking_schedule();
  `);
  assert.deepEqual(
    (await a.query("select id from public.bookings where status='cancelled'")).rows,
    [{ id: 3 }],
  );
  assert.deepEqual(
    (await a.query("select booking_id from public.shoot_rooms where status='closed'")).rows,
    [{ booking_id: 3 }],
  );
  assert.equal(
    (await a.query('select * from public.schedule_entries where booking_id=4')).rowCount,
    1,
  );
  assert.equal((await a.query('select * from private.booking_events')).rowCount, 1);
  assert.equal(
    (await a.query('select * from public.notifications where booking_id=1')).rowCount,
    1,
  );
  await a.query('rollback');
  process.stdout.write(
    'Unrestricted shoot confirmation, pending expiry, reminders and schedule preservation passed\n',
  );
}
let started = false;
try {
  const file = join(dir, 'password');
  writeFileSync(file, password, { mode: 0o600 });
  run(
    'initdb',
    '--no-sync',
    '-E',
    'UTF8',
    '--locale=C',
    '-U',
    user,
    '--auth=scram-sha-256',
    '--pwfile=' + file,
  );
  try {
    run('pg_ctl', '-l', join(dir, 'pg.log'), '-w', '-o', '-h 127.0.0.1 -p ' + port, 'start');
  } catch (error) {
    throw new Error(readFileSync(join(dir, 'pg.log'), 'utf8'), { cause: error });
  }
  started = true;
  await verify();
} finally {
  await Promise.allSettled([a.end(), b.end()]);
  if (started) run('pg_ctl', '-m', 'fast', '-w', 'stop');
  rmSync(dir, { recursive: true, force: true });
}
