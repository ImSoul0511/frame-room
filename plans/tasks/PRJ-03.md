# PRJ-03 · Project teams and bookings

## Decisions

The old unique constraint on `bookings.project_id` forced a single contract
per project. Both database and API used that assumption. The project now has
a permanent lock timestamp and a private snapshot of provider identities.
The first request can still start from a public service or private quote.
The selected provider joins the snapshot alongside current photographer
members without gaining membership. Pending photographer invitations block
the operation even when the request targets a different provider.

The project row serializes invitations, acceptance, member removal and
booking creation. A failing request rolls back the snapshot, booking and
initial brief together. Each provider has a partial unique index covering
every status except rejected and cancelled. Completed contracts remain
effective. A removed member cannot be booked again. Contracts, shoot rooms
and approved versions retain their existing participant checks.

Studio contracts use the studio ID. Assigned staff are never added to the
snapshot through assignment. Project list and detail choose a readable
contract in the current workspace. Selecting another contract routes edits,
withdrawal, photos and messages to that booking. Assistant changes that need
a single booking fail closed if multiple effective bookings are visible.

## Release and legacy review

1. With authorization, have the database reviewer run the [read-only audit](../../supabase/audits/project-roster.sql)
   after PRJ-01. Review each flagged ID. A direct provider without membership or
   a member with no direct contract can be legitimate. Resolve ownership or
   deleted-project discrepancies and review members added after the first
   booking before rollout. Historical acceptance times cannot be reconstructed
   from current membership alone.
2. Back up the target and quiesce writes. Apply the [migration](../../supabase/migrations/20261218000400_project_roster.sql)
   in one transaction with the matching API and web release. Every previously
   booked project locks at the original request time, even after cancellation.
   Backfill retains the actual provider and current photographer members.
   Pending invitations remain pending and may be declined or revoked. No
   memberships, bookings, agreements or staffing records are created or removed
   by the backfill. Unbooked projects remain open.
3. Compare IDs and counts, check participant access and run the rollback
   verifier on an authorized disposable target. Regenerate database types
   from the reviewed schema according to the repository workflow. Roll back
   the transaction if pre-release checks fail. After multiple bookings exist,
   use a forward fix. Restoring the original unique constraint would conflict
   with valid history.

## Local verification

Run `node apps/api/test/project-roster-races.mjs` with PostgreSQL 15 or later
on PATH or set `PG_BIN` to its binary directory. It uses a temporary local
cluster, a minimal pre-migration schema and two independent sessions. It
checks blocking via `pg_blocking_pids`, migration preservation and seven races.
The synthetic audit flagged one direct booking without membership, one
late member and one open invitation. These are fixture results only.
No hosted project was inspected, migrated or deployed.

The full rollback fixture in `apps/api/src/verify-database.ts` exercises the
application services. Route tests cover invitation and booking refusals.
Playwright exercises the localized confirmation, provider eligibility,
contract selection, editing and withdrawal using isolated HTTP fixtures.
