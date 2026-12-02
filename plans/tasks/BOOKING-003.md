# BOOKING-003: Confirmed shoot timeline

Status: Testing
Owner: Codex

## Goal and acceptance criteria

- Show only confirmed shoots in the booking list and month calendar.
- Sort shoots by scheduled start, and show a sequential number before the service,
  client name, and full start/end date and time.
- Remove confirmation badges from the list and selected-day agenda.
- Mark every occupied date for overnight shoots, and sort the daily agenda by time.
- Preserve responsive layouts, keyboard access, and English/Vietnamese copy.

## Implementation and impact

The list and calendar share confirmation filtering and chronological ordering.
Both display full date ranges in Vietnam time (GMT+7). The list uses ordered-list
semantics and a connecting line between cards. The selected-day agenda uses the
same shoot numbers and places personal busy blocks in chronological order.

| Layer    | Change and compatibility                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------- |
| API      | Existing authorized booking list joins profiles for `clientName`; statuses and booking access remain unchanged.     |
| Shared   | Optional `Booking.clientName` keeps detail/workspace and mutation responses compatible.                             |
| Web      | Filter and sort the displayed list/calendar, show both time endpoints and client names, remove confirmation badges. |
| Database | Reuse existing profile foreign keys and public profile reads; no schema, RLS, lifecycle, or migration changes.      |
| OpenAPI  | Existing business registration exposes generic response schemas; no route identifier or input changes.              |

Consulted the FrameRoom Astryx screen and contract-change skills. Existing React
Router links, QueryState, Action, and the current calendar styles are reused.
No new Astryx controls are needed. CLI component discovery and Button lookup
confirmed `@astryxdesign/core/Button` with `label`, `isLoading`, `isDisabled`, and
`variant` props, as used by Action. The CLI also printed a setup suggestion;
initialization was not run because it is outside this task.

## Verification

- Passed: 325 Vitest tests across 33 files, including confirmation filtering,
  stable chronological order, Vietnam day boundaries, overnight occupancy,
  midnight exclusion, and the authorized API response with client names.
- Passed: `pnpm -r typecheck` and `pnpm format:check`, using Node 22.13.0 and
  pnpm 9.15.0.
- Passed: two isolated Edge Playwright scenarios with synthetic Auth/API fixtures
  and an America/New_York browser timezone. Verified confirmed-only cards and
  calendar markers, full ranges, matching sequence numbers, client names, sorted
  daily agenda, December/January navigation, Today in Vietnam time, keyboard
  focus, empty state in English, and no uncaught browser errors.
- Passed: 1280px and 375px browser layouts without horizontal page overflow;
  inspected `.artifacts/booking-timeline-1280.png` and
  `.artifacts/booking-timeline-375.png` (local, untracked evidence).
- Blocked: `pnpm docs:check` reports the pre-existing missing link from
  `BOOKING-002-plan.md` to `report/BOOKING-002-plan-vi.md`. No report files changed.
- Passed: `pnpm lint`, `pnpm build`, and `git diff --check`. The web build retains
  Vite's non-blocking warning about a bundle over 500 kB.
- Live database integration was not run; API verification uses the existing
  injection harness, and UI verification uses isolated fixtures.

Reproduction: `pnpm exec playwright test tests/e2e/booking-calendar.spec.ts`
(set `FRAME_ROOM_E2E_CHANNEL=msedge` where Chromium is unavailable). Verification
used the existing local `.artifacts/booking-002.playwright.config.ts` with Edge.

Existing discovery and workspace edits are preserved. Started on
`fix/BOOKING-003-confirmed-shoot-timeline`; another workspace action switched to
`dev` at the same HEAD during verification. All changes remain uncommitted.
Origin refs fetched successfully. No commit, PR, or deployment requested.
