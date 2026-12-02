# WORKSPACE-001: Align account workspace cards

Status: Testing
Owner: Codex

## Goal and scope

Align the top of the account navigation card and the first page heading card,
including the Studio page. Reuse the existing layout and responsive breakpoints.

## Acceptance criteria

- [x] The navigation and Studio heading cards share the same top edge on desktop.
- [x] Mobile navigation stays above the heading without horizontal page overflow.

## Implementation

Remove the first page heading's inherited 25px top margin inside the account
content. Keep the workspace padding and mobile grid gap as the spacing owners.
No components, strings, interactions, API contracts, permissions, or database
objects change. The FrameRoom Astryx screen skill was consulted; component API
lookup is inapplicable because this change only adjusts an existing CSS layout.

## Verification

- Passed: isolated Microsoft Edge browser checks on `/studio`, using synthetic
  Auth/API fixtures at 1809x678, 1280x900, 900x400, and 375x900.
- Desktop navigation and heading top coordinates match exactly: 219px at 1809px
  and 1280px widths, and 219.796875px at 900px width. Restoring the previous margin
  in the browser reproduces the 25px offset.
- Mobile retains the 20px gap between navigation and heading. No viewport has
  horizontal page overflow. The create button remains keyboard focusable, and
  the browser reports no uncaught page errors.
- Inspected screenshots in `.artifacts/workspace-alignment-1280.png` and
  `.artifacts/workspace-alignment-375.png` (local, untracked evidence).
- Passed: `pnpm exec prettier --check apps/web/src/curation.css plans/tasks/WORKSPACE-001.md`
  and `git diff --check`.
- No permanent test is added for this small, reversible spacing adjustment.
  Business/API behavior was not changed or independently verified.
- Work is on `fix/WORKSPACE-001-align-account-cards`; origin refs were fetched.
  Existing discovery changes remain in the working tree. No commit or PR created.
