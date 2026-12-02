# PROJECT-001: Existing project information and member settings

Status: Testing
Owner: Codex

## Goal and scope

Honor the user's request to remove the concept board, duplicated exploration
prompt, creative assistant, and project planning form from existing projects.
Show saved project information and move member access management into project
settings. Remove the booking assistant tab and reuse the existing title/concept
when editing a booking agreement.

## Implementation and contract

- Reuse Astryx-backed `Field`, `Action`, `Form`, `Modal`, `QueryState`, and
  `Feedback` wrappers. `ProjectMembers` uses TanStack Query for server data,
  shared Zod username validation, and separate English/Vietnamese locale strings.
- `ProjectPage` shows existing details and members. Owner settings add existing
  accounts by username and remove explicit membership. The owner cannot be
  removed. Project deletion reports errors in place before navigating on success.
- GET/POST project `/members` and DELETE project `/members/:userId` are registered
  with shared response schemas. The verified actor is derived from Auth. Writes
  lock the project and require ownership before looking up or changing members.
- Migration [20261203000100_project_members.sql](../../supabase/migrations/20261203000100_project_members.sql)
  adds an immutable composite membership join, FK/user index, read policy, and
  membership-aware `can_read_project_details`. The existing `can_read_project`
  continues to guard AI/history/artifact content; artifact API reads explicitly
  use that existing boundary. Booking/room access is not inherited by members.
  Shared wire types, API documentation, ERD, table and RLS docs are updated.
- The membership list always includes the owner, so a separate empty state is
  inapplicable. Queries show loading, error and retry; submissions disable repeats.
  Invalid/missing usernames preserve input and existing members. Removal has a
  confirmation dialog and preserves the list on API failure.

## Authorization and failure matrix

| Actor                       | Read project/members                      | Add/remove members           | Edit/delete project  | Booking/room access |
| --------------------------- | ----------------------------------------- | ---------------------------- | -------------------- | ------------------- |
| Anonymous                   | Denied                                    | Denied                       | Denied               | Existing rules      |
| Owner                       | Allowed                                   | Allowed; cannot target owner | Existing owner rules | Existing rules      |
| Explicit member             | Allowed while project is live             | Denied                       | Denied               | Existing rules      |
| Authorized provider/manager | Existing provider rules                   | Denied unless owner          | Denied unless owner  | Existing rules      |
| Unrelated user/admin        | Denied unless separately authorized       | Denied                       | Denied               | Existing rules      |
| Removed member              | Denied unless another access path remains | Denied                       | Denied               | Existing rules      |

Concurrent add/remove requests serialize on the project row. Repeated addition is
idempotent through the composite PK and `ON CONFLICT DO NOTHING`; repeated removal
is harmless. Missing accounts, owner targets, and forbidden writes leave the join
unchanged. The API does not accept an actor ID or role from request bodies.

## Verification

Environment: Windows, Node 24.11.1, pnpm 9.15.0; isolated Edge browser/API fixtures.
The repository expects Node 22.13 to 22.x. Direct compiler commands and `pnpm exec`
were used; nested pnpm scripts used a process-local `npm_config_engine_strict=false`.

| Check/scenario                                            | Status  | Evidence                                                                                    |
| --------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------- |
| Shared build; web and API type checks                     | Passed  | Direct `tsc -p` commands                                                                    |
| API authorization and project regression tests            | Passed  | 35 tests across member HTTP/service, projects, projects-delete and route test files         |
| Changed TypeScript lint and formatting                    | Passed  | Scoped ESLint, Prettier checks                                                              |
| Web production build                                      | Passed  | `pnpm --dir apps/web exec vite build`; existing chunk-size advisory                         |
| Project membership browser flow                           | Passed  | Isolated Edge add, persisted fixture reload, remove, owner protection and member view       |
| Username error and validation                             | Passed  | Isolated fixture errors retain input/list; corrected fixture envelope and scoped assertions |
| New project creation navigation                           | Passed  | Existing optimistic-updates browser regression                                              |
| Responsive rendering                                      | Passed  | 375px and 1280px; no horizontal overflow; screenshots inspected                             |
| Booking agreement reuse                                   | Passed  | Isolated Edge regression; submitted brief retains the existing title/concept                |
| Cloud migration replay, direct RLS and generated DB types | Blocked | No designated disposable Cloud test target configured                                       |

Astryx screen and Supabase migration skills were read. Installed Astryx CLI
lookups `component --list` and `component TextInput Button` passed. Reused
`@astryxdesign/core/TextInput` and `@astryxdesign/core/Button` through existing
wrappers, including label, value, onChange, status, isDisabled and isLoading.
Screenshots: `.artifacts/project-settings-1280.png` and
`.artifacts/project-settings-375.png` (untracked local evidence).

## Remaining prerequisites

No hosted database changes were made. The migration skill requires confirmation
of the intended Cloud project and authorization before hosted actions, plus
replay/direct-role checks on a disposable project. Obtain that target and the
database review, compare migration history/dry run, replay the migration, verify
owner/member/outsider/removed access through authenticated browser roles, then
regenerate DB types and promote through the documented Cloud workflow.

For rollback, deploy the previous project repository code and restore the
`projects_read` policy to `can_read_project`, then drop `project_members_read`,
`can_read_project_details` and `project_members`. Preserve membership rows for
later reapplication. Do not drop the table while the membership-aware access
helper references it. Bookings, project data and media are not rewritten.

Documentation link check found an existing unrelated missing link in `plans/tasks/BOOKING-002-plan.md` to `report/BOOKING-002-plan-vi.md`. This task did not change those files.
