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
