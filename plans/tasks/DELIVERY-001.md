# DELIVERY-001 — Photo selection and delivery

Status: Testing

The booking must show who acts after a client submits a selection. Show the current
stage on the booking list and in the workspace. Give the client a visible confirmation
step and the provider immediate access to selected photos and private file preparation.
Keep client approval mandatory for delivery of modern packages. Preserve revision,
album, print and legacy rules. Verify with route tests and browser fixtures for both roles.

## Implementation

| Layer          | Behavior and compatibility                                                                                                                                                                                                                                                                                                                           |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared and API | An optional `proofingStage` on the booking list and a shared function for the workspace distinguish selection, approval, revision and delivery. The booking lifecycle enum stays unchanged. See the [API contract](../../docs/api/mvp.md).                                                                                                           |
| Web            | Project photos and booking details use the current round. A client can confirm above the gallery. The provider can filter submitted photos, prepare files and deliver after confirmation. Existing Astryx Button through Action, FilePicker, Feedback and native checkbox handle input. English and Vietnamese copy live in the locale dictionaries. |
| Uploads        | Only positive-quota first-round select packages can newly stage files before approval. Both original file endpoints recheck provider, booking and gallery eligibility. The image upload route uses the same check. A revision request blocks staging.                                                                                                |
| Database       | No migration or change to RLS or generated types. Existing delivery approval, current-round and attendance triggers still govern delivery. The workspace signs staged files for providers and withholds client downloads until delivery.                                                                                                             |

## Verification

- Eight Playwright scenarios passed across selection-save, photo-proofing and booking-calendar. Two isolated browser sessions exercised provider filtering, upload before approval, hidden client files, confirmation, delivery and the client download link. API and Storage responses were mocked. Inspected 375 × 740 and 1280 × 900 screenshots under ignored `.artifacts/delivery-final`.
- Fastify tests cover the list projection, upload tickets and registration for select, print and album modes. All 439 Vitest tests passed across 42 files. Workspace ESLint, TypeScript and builds passed on Node 22.13.0. The web entry chunk remains large.
- Prettier passed. `pnpm check` stopped at `pnpm docs:check` on three existing plans. BOOKING-002 and STUDIO-OPERATIONS reference missing reports. PHOTO-SEARCH-PROOFING contains untranslated text and references a missing schema. The remaining checks ran separately.
- No local or disposable Supabase test database was configured for `pnpm test:db`. Live file transfer and the reported booking were not exercised.
- Started on a task branch from the active deploy checkout, which included 20 additional commits over origin/dev. No commit, push or deployment. [Reviewer acceptance](../../docs/contributing.md#commits-and-prs) is pending.

## Revision wording follow-up

The gallery now names the action available to each participant in English and
Vietnamese. Photo and album clients request edits. Print clients request a layout
and can request changes on subsequent proofs. Only legacy packages with a positive
quota and no mode offer reselection. The provider sees the next upload or Drive
step before accepting a request. Clients waiting for a preview see a status message
until the provider adds one. The existing Action wrapper uses the Astryx Button
with its label, onClick, isLoading and isDisabled props. No permission, API,
revision allowance or delivery rule changed.

All 12 Playwright scenarios across booking-calendar, photo-proofing and
selection-save passed across two runs after correcting a stale album button
expectation. The four revision fixtures use keyboard activation at 375px for
the client and 1280px for the provider with mocked responses. Web TypeScript,
targeted ESLint and Prettier passed on Node 24.11.1 with engine enforcement
disabled for these checks. No live booking or deployment was involved.

## Selected photos and Google Drive

The follow-up supersedes the optional retouch filter and the original no-migration scope.
If a client selects images 3 and 8, both users continue to see those two slots.
Replacing image 3 leaves image 8 and the original files intact. A Drive link can
be used alone or alongside these files.

| Layer               | Implementation and compatibility                                                                                                                                                                                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web                 | Gallery and delivery use the latest proof per selected original. Existing FilePicker, Action and Drive dialog controls handle replacement and links. Unlinked historical proofs remain reviewable without inferring matches by filename.                                                                                                         |
| API and shared      | [API contract](../../docs/api/mvp.md) documents the selected image ID, round and Drive operations. The provider must be authorized and the booking editable. A client can submit feedback against the active proof and retains approval rights.                                                                                                  |
| Database            | Apply [the migration](../../supabase/migrations/20261213000700_selected_photo_replacements.sql) before the API. Per-round unique keys keep one preview and one final file per original. Drive rows have no Storage path. The existing delivery policy and a restrictive round check protect links. No new grants, buckets or Realtime changes.   |
| Access and recovery | Anonymous users, outsiders and metadata-only roles cannot write. Provider-side participants can stage files. Clients receive current delivery links after delivery. For rollback, stop new writes, preserve linked rows and use a forward repair before switching to a file-only reader. Replaced Storage objects are not automatically deleted. |

Disposable Cloud replay, real participant RLS checks, regenerated types and
database review remain pending. No Cloud project was modified.

All 443 Vitest tests passed. The 13 targeted Playwright cases passed across runs.
An initial viewport failure with a Drive link prompted placing the delivery button
beside the source controls. The three affected browser cases passed on rerun.
API and web typechecks, targeted ESLint and Prettier passed. The web build passed
before that last layout adjustment with the existing chunk warning. A synthetic
in-memory PGlite check on a reduced schema exercised the migration, both replacement
upserts, Drive uniqueness and the restrictive round policy. Browser tests used
mock responses and did not access live Drive files.
