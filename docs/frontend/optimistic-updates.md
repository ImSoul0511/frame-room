# Optimistic web updates

Authenticated writes through `api`, `post`, and `patch` start a user-scoped
optimistic transaction before the network request. The endpoint projections live
in `apps/web/src/lib/optimistic-*.ts`; the cache client is shared with the app's
TanStack Query provider. Components should not implement an additional snapshot
and rollback for these requests.

`OptimisticCache` retains each query's base data and replays outstanding changes
in submission order. Rejecting one operation removes only that operation. Fresh
query results become the new base, with pending changes reapplied, including
when the user opens another page. Successful responses replace temporary IDs and
provide canonical fields. After all outstanding writes settle, related server
queries revalidate in the background. Forms do not wait for those reads.

`OptimisticStatus` announces saving and errors in English or Vietnamese, including
after the original form unmounts. Draft text remains available for retry. Temporary
records have `pending-` IDs and their dependent actions/navigation must be disabled.
Changing accounts clears both the journal and the user-scoped query cache, and
late responses cannot repopulate a cleared cache.

Use `useTask` options for immediate navigation/dialog updates and rollback recovery.
Its optional `preview` starts a transaction around an entire composite task, such
as avatar/cover upload plus attachment, with an object URL released on settlement.
Existing portfolio/gallery previews and messaging bubbles display pending uploads
or messages. Signed URLs, upload authorization, generated AI content, credentials,
and multi-resource AI confirmations still require actual server responses.

When adding a write endpoint, add its predictable cache projection to the matching
domain module and add a delayed-response/rollback regression. Unrecognized writes
still show synchronization/errors and revalidate on settlement; they require a
projection to display a predicted data change. Do not invent server IDs, signed
URLs, permissions, or completed AI output. Server validation remains authoritative.

Verification:

```sh
pnpm exec vitest run apps/web/src/lib/optimistic-cache.test.ts apps/web/src/lib/api.test.ts
pnpm exec playwright test tests/e2e/optimistic-updates.spec.ts
```

See [UX-001](../../plans/tasks/UX-001.md) for scope and verification results.
