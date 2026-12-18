# FrameRoom MVP API

Status: implemented under MVP-001, pending team review. This is the implementation
contract; [draft v0](contract_v0.md) remains historical design context. The running
API exposes `GET /v1/openapi.json` with route request schemas. Shared Zod contracts
are in `packages/shared/src/business.ts` and `locale.ts`.

## Common behavior

- Business responses use `{ data }`. Health returns its own response shape.
- Errors retain `{ error: { code, message, details: [{ reason }] } }`. Clients localize
  machine-readable reasons; backend English messages are not UI copy.
- Protected requests require a verified Supabase bearer identity. Browser metadata
  never grants roles. The server verifies the identity with Supabase Auth.
- `Accept-Language: en` or `vi` controls AI replies, briefs, proposals and culling suggestions. English is the default.
- IDs are UUIDs. Business IDs use UUIDv7; profile IDs preserve Supabase Auth IDs.
- AI job submissions accept a UUID `Idempotency-Key`; retries with that key return
  the existing own-project job. Reusing it across users/projects is a conflict.
- Scheduling and actions carry the expected booking/project version. Conflict
  responses never silently overwrite the other participant's changes.

## Account and workspace boundaries

- Public signup and profile completion use only client onboarding. POST and PATCH `/v1/me` reject role fields. GET `/v1/me` returns the effective admin role alone for dedicated accounts. Both admin roles are excluded from authenticated business endpoints. Admin writes and account management require `system_admin`. POST `/v1/photographers/me` requires existing studio management authority.
- Verified GET `/v1/me/username-availability?userName=...` checks personal names. Manager GET `/v1/studios/:id/username-availability?userName=...` checks the separate studio namespace. Both return `{ available: boolean }` inside the usual envelope. Only a successful save claims a name. Studio PATCH accepts the supported profile fields or a username change.
- Optional `studioId` scopes GET `/v1/creative-projects`, its detail, `/v1/bookings/:id/workspace`, `/v1/team-conversations` and `/v1/project-conversations`. Project results may include `serviceStudioId` for the booking provider. A client's own booking does not confer studio access. The server checks workspace access before signing files.
- GET `/v1/bookings?studioId=...&studioStatus=upcoming` returns permitted confirmed work still in progress or ahead, nearest first. The pending filter requires management of that studio. Both filters require a studio ID and apply before pagination. Completed booking value represents agreements, without payment tracking.
- Manager GET `/v1/studios/:id/invitations` returns sent invitation ID, display name, username, avatar path, role, status and creation time. Team entries include nullable `avatarPath`. Managers retain the existing revoke operation.
- GET `/v1/me/portfolio-bookings` includes nullable `projectId` and `projectTitle` for visible projects, `clientUserName`, `clientAvatarPath`, eligible `photoCount` and `requests` with delivery ID, latest status, requested and updated times for the participating photographer. Preview URLs come only from the authorized workspace. Approval, decline and copy remain separate per delivery.
- DELETE `/v1/services/:id` deactivates and timestamps the package. New requests use active offerings under a shared lock. Pending and historical bookings retain their original snapshots and selected add-ons.

## Routes and boundaries

| Group         | Implemented interface                                                                      |
| ------------- | ------------------------------------------------------------------------------------------ |
| Profiles      | GET/POST/PATCH `/v1/me`; GET `/v1/me/studios`, `/v1/me/invitations`                        |
| Photographers | GET lists/detail/me; POST/PATCH `/v1/photographers/me`; PATCH `/v1/photographers/me/cover` |
| Discovery     | GET `/v1/explore`, `/v1/photographers`, `/v1/studios`, provider detail, `/v1/tags`         |

| Studios | POST/PATCH studios; team, membership roles/departure, invitations and responses, resources, dashboard |
| Catalog | Personal/studio portfolios and services, image registration and tags, service add-ons, soft deletion |
| Projects | GET/POST `/v1/creative-projects`, GET/PATCH/DELETE detail; references, artifacts, assistant history, actions, jobs |
| Assistant | POST project `/assistant` for brief/action; POST project `/chat` for AI SDK UI streaming |
| AI jobs | POST project `/ai-jobs` returns 202; GET project jobs or `/v1/ai-jobs/:id` |
| AI actions | POST `/v1/ai-actions/:id/confirm` or `/reject`; caller, state, expiry, and versions checked again |
| Booking | POST booking-requests; booking detail/workspace; versioned transitions, assignment, reassignment and cancellation |
| Agreement | POST booking brief versions; approve the latest version or record a revision request |
| Conversations | Direct inbox via GET /v1/conversations?scope=direct; confirmed booking rooms via GET /v1/project-conversations; cursor-paginated messages and authorized attachments |
| Shoot Room | Booking-scoped messages, milestones, decisions and protected attachments during collaboration |
| Proofing | Watermarked gallery previews, round-specific photo feedback, quota, revision requests and final-file gate |
| Completion | POST booking deliveries and reviews; 168-hour automatic completion; administrator dispute holds |
| Schedule | GET `/v1/me/timeline`, `/v1/me/schedule`; POST/DELETE own/resource blocks |
| Moderation | POST reports on public content; audited report decisions and review reassessment |
| Media | POST `/v1/uploads?bucket=...&scopeId=...` with one multipart image; API validates, normalizes and writes Storage |

`GET /v1/team-conversations` lists existing studio groups for the caller's current
studio memberships. The legacy `POST /v1/studios/:id/team-conversation` returns the
same existing conversation ID to a current member, or `404 not_found` if no group
is accessible. Opening a group is read-only.

Every customer and studio pair shares one direct conversation across the studio's
current managers. For managers, `GET /v1/conversations?scope=direct` marks these
threads with `canReplyAsStudio` and tracks the latest incoming customer message.
Direct replies from the provider side of a studio conversation have
`senderStudioId` and use the studio name as `senderName` in message history.
The underlying `senderId` continues to record the individual sender.

Creating a booking adds a `booking_requested` system message to the customer and
provider's direct conversation in the same transaction. The message records the
client as sender. Message history includes the booking ID and service name for
participants who can read the booking. A retried booking request keeps its
original invitation. Migration `20261212000100` adds invitations to existing
bookings using their original timestamps.

Studio managers replace the shared avatar and cover through
`PATCH /v1/studios/:id/profile-images` after uploading the image with the studio
as upload scope. Public studio detail and studio chat use the studio image.

Only the booking client may directly create a new brief version. The existing
initial request and mutually accepted room decision paths are separate.
The photographer owner or studio manager can review, accept or request changes
before the cutoff. An assigned photographer alone cannot manage a studio agreement.
A revision to a confirmed booking leaves its agreed version and reservations
unchanged until the latest open proposal passes approval and conflict checks.
New requests use `newBooking`, direct revisions use `briefReviewRequired` and
agreed time changes use `shootTimeChanged`. Migration
`20261218000200_booking_feedback.sql` retires generic status updates for new events.
The workspace exposes nullable `previewSentAt` and `finalSentAt` from the first
recorded proofing and delivery transitions. Official submissions before the
scheduled start return 422 with `submission_too_early` when otherwise eligible.
Deadlines do not lock late submissions. Existing round, attendance and approval
requirements still apply.

The scheduled start closes shoot brief changes, schedule changes and mutual
cancellation requests. A schedule check cancels unanswered pending bookings at
the start. With `20261218000600_unrestricted_shoot_confirmation.sql`, confirmed
bookings no longer expire after 24 hours. The provider can confirm a finished
shoot at any time while the booking is `confirmed`. This moves the booking to
`in_progress` and enables preview uploads without changing the agreed schedule
or deadlines. Publishing previews still requires the scheduled start. Active
project chat also supports proofing and delivery.

Booking workspace briefs include a nullable `revisionReason`. Only the booking
client and authorized provider managers receive the latest recorded reason for
that exact version. This field does not expose the underlying event log.

In an editable proofing round, the provider can upload image files or attach a
shared Google Drive folder using `PATCH /v1/bookings/:id/gallery-drive`. The
client can select uploaded image IDs, enter filenames from the current Drive
folder, or combine them up to the booking quota. FrameRoom stores the selected
filenames with the folder and uses Google Drive sharing permissions for folder access.

`GET /v1/bookings` includes an optional `proofingStage` for bookings in `proofing`.
The list and workspace derive the stage from the current gallery round and the
booking's service snapshot. Submitting photos and confirming them are separate
client actions (`POST /v1/bookings/:id/selections` and `POST /v1/bookings/:id/selections/approve`).
For first-round `select` packages with a positive quota, the provider can prepare
private files during `awaitingSelectionApproval`. After confirmation the stage
is `preparingDelivery`. Album, print and subsequent rounds still require approval
before file registration. Legacy snapshots without a mode retain their submission gate.
A pending revision blocks uploads and delivery. Clients receive download links
only after the provider transitions the booking to `delivered`.

For packages with a proofing mode, reopening a revision creates a private draft
(`preparingProof`). The provider calls `POST /v1/bookings/:id/gallery/publish` with
`{ round }` after preparing the images or Drive links. This locks edits, makes
the current proof visible and sends one `revisedProofReady` notification to the
client. Empty and stale drafts cannot be published. Legacy reselection opens
immediately. A review-only submission needs a new photo or album note, or
explicit approval with `{ round, imageIds: [], approve: true }`. Group edits
remain available to providers for current-round photos throughout proofing.

For a positive-quota `select` package the client may submit
`{ round: 1, imageIds: [], skipRetouch: true }` to `POST /v1/bookings/:id/selections`
instead of requesting edits. This approves the first round and moves directly
to delivery preparation. The workspace returns `gallery.skippedRetouch` and
keeps previews visible. The waiver cannot include picks, notes or a separate
approval. It does not apply to print, album or subsequent review rounds.
Delivery uploads may mix archives and photos. Each file is registered separately
for the current round. Only individual JPEG, PNG and WebP files can be requested
for portfolio use after completion.

For a positive-quota `select` package, the submitted first-round selection is the
retouch list. Later feedback leaves that list intact. In a draft revision,
`POST /v1/bookings/:id/gallery-images` requires the selected `originalImageId`,
current `round` and a verified preview path for that round. Repeating the request
with a different file replaces that proof in place. The original and prior rounds
are retained. Unselected originals are omitted from the submitted workspace.
The same target fields on `delivery-upload` and `deliveries` associate a private
original-quality file with the selection. Each original has at most one such
file per round. Non-targeted files and archives remain supported. A foreign or
unselected target fails with `invalid_selection` and stale rounds with `stale_version`.

The initial Drive selection uses folders. Subsequent `gallery-drive` previews also
accept Google Drive file links. The client sees these links after publication. Providers
can stage separate Drive links via `PATCH /v1/bookings/:id/delivery-drive` with
`{ round, url, label? }`. Include the returned `id` to edit, or send `{ round, id,
url: null }` to remove. Only HTTPS file and folder share links on drive.google.com
are accepted. The workspace returns each current delivery link as `driveUrl` and
`url` under the same visibility rules as files. A Drive link alone can satisfy the
delivery requirement. Saving a link alone does not transfer files or modify access.

For first-round previews the web client can also import JPEG, PNG and WebP files
from the top level of a link-readable folder. Set `VITE_GOOGLE_DRIVE_API_KEY`
before building the web app. Restrict the browser key to the web origins and
Google Drive API. The browser lists and downloads files through Drive v3 and
uses the standard private preview upload and gallery endpoints. When converting
a saved folder, the client removes the link only after all uploads succeed and
sends `expectedUrl` to avoid removing a link another editor changed.

After completion, POST `/v1/bookings/:id/deliveries/:deliveryId/portfolio` with
`{ action: "request" }` as the photographer, or a participating studio
photographer recorded in attendance. The client responds with
`{ action: "approve" | "decline", photographerId }`. Only the requesting
photographer can then send `{ action: "copy", portfolioId? }` for an approved
JPEG, PNG or WebP delivery. This creates a new personal draft when no draft
is specified. The copy uses the usual portfolio verification and duplicate
checks. The private booking event history tracks each decision per file and
photographer. The workspace returns `portfolioSamples` and the project list
returns `sampleAction`, `bookingRole`, `bookingStatus`, `scheduledStart` and,
during proofing, `proofingStage` for authorized participants.

`GET /v1/services/:id` returns `{ service, provider, portfolios, addOns }` for an
active service of a visible provider. Linked portfolios appear once published,
with up to four visible image previews each. Add-ons must be active and undeleted.
Unavailable services return `404 service_not_found`.

Service creation and updates accept optional `portfolioIds`. The API saves links
in the same transaction as the service, and each portfolio must belong to the same
photographer or studio as the service. Omitting the field on update preserves links.
Sending `[]` removes them all. A missing, deleted or differently owned portfolio
returns `404 portfolio_not_found`. `GET /v1/me/services` includes the saved IDs.
This requires migration `20261203000200_service_portfolios.sql`.

Photographer covers require migration `20261125000100_photographer_cover.sql`.
Upload a JPEG, PNG or WebP image with `POST /v1/uploads?bucket=profile-covers`,
then send its returned `storagePath` as `coverPath` to
`PATCH /v1/photographers/me/cover`. The server verifies the caller owns the
uploaded image and a photographer profile. Public photographer detail returns
`coverPath`; the UI falls back to a published portfolio cover when it is null.
The bucket is public, so uploaded covers are publicly accessible.
Photographer detail also exposes the account's public `avatarPath`; clients use
the account avatar or show initials when no image is available.

`GET /v1/me/notifications/pages` returns the authenticated recipient's
notifications as `{ items, hasMore }`, with `page` (default 1), `pageSize`
(default 10, maximum 50), and `unread` (`true` or `false`). The existing
`GET /v1/me/notifications` array response remains available for the header.

Pending project invitations appear in the list, pages and summary as
`projectInvitation` with the invitation ID, `projectTitle` and `inviter`.
The invitation itself supplies the notice. Reading it stores a receipt in
`notifications` without changing membership or responding to the invitation.
Answered or revoked invitations and deleted projects leave the inbox.

Project archiving requires migration `20261215000100_project_archives.sql`.
`GET /v1/creative-projects` returns current projects by default. Pass
`?archived=true` to list the caller's archived projects. Filtering precedes the
100-project limit. Project detail includes `archived` for the caller and
`bookingStatus` when the caller can read the booking.
Project owners and managers of studio-owned projects can send
`PATCH /v1/creative-projects/:id/archive` with `{ "archived": true }` for a
completed booking. Other states return `409 project_not_completed`. Send
`{ "archived": false }` to restore. Both operations are idempotent and return
the requested flag. They leave project access, membership, history, delivery
files and other users' lists unchanged.

Project deletion requires migration `20261125000200_soft_delete_projects.sql`.
The owner or a manager of the owning studio may soft-delete a project with no
bookings or only rejected bookings. Any other booking across the project or
a queued or running AI job blocks deletion. Project access ends for all members.
Records and stored files remain.

For a provider whose visible bookings are all rejected, the same DELETE route
removes only their own list entry. It uses the per-user visibility record from
`20261215000100_project_archives.sql`. Rejected entries appear in neither list.
The client retains the project and booking history. A later booking is visible
again. Other project members have read-only settings.

Project membership uses `20261203000100_project_members.sql` and
`20261218000100_project_invitations.sql`. GET `/v1/creative-projects/:id/members`
includes pending recipients only for the owner or owning studio managers.
They can POST one of `{ userId }`, `{ userName }` or `{ email }` to invite
an account. It returns a member summary with role `pending`. Existing members
and duplicate open invitations return 409. DELETE
`/v1/creative-projects/:id/members/:userId` revokes an invitation or removes
an ordinary member. Owners and owning studio managers are protected.
GET `/v1/me/project-invitations` returns the recipient's open invitations
with `id`, `title`, `inviter` and `locked`. PATCH `/v1/me/project-invitations/:id`
accepts only `{ accept: boolean }` and returns `{ accepted: boolean }`.
An unknown, already answered or other user's invitation is unavailable.
Only acceptance creates membership and enables project references and the
project group. Booking, shoot-room and management permissions stay separate.
Owners and owning studio managers can POST `{ term }` to `/v1/creative-projects/:id/member-candidates`
to get eligible accounts by display name, username or full verified email. The
suggestions include account IDs, usernames, display names and avatar paths.

With `20261219000100_project_studio_invitations.sql`, personal project owners
can also look up a visible studio by name or username and POST `{ studioId }`
to the members endpoint. Results identify providers by `providerType` and
`providerId`. A studio invitation targets its creator if still an eligible
manager, otherwise the longest-serving eligible manager. The recipient sees
`studioName` in the invitation. Only that current manager gains project details
and group access on acceptance. The studio and the manager's personal profile
can be invited independently. DELETE `/v1/creative-projects/:id/studios/:studioId`
revokes or removes the studio before the first booking. The compatibility
field `pendingPhotographers` counts both pending photographers and studios.

Migration `20261218000400_project_roster.sql` changes the relationship to one
project with many bookings. Project list and detail return `rosterLockedAt`,
`pendingPhotographers`, `roster` and `projectBookings`. Only the owner sees
the pending count and provider roster. Other callers receive a zero count
and an empty roster. History includes only contracts visible to
the caller in the requested workspace. The compatibility field `bookingId`
prefers an ongoing contract, then a completed one, then a cancelled or rejected
one, newest first in each group. Use the individual booking ID for all changes.
Private quotes include `providerType` and `providerId` for project selection.

Only the project owner can book. The first successful insert fixes the set
of accepted photographers and studios plus the directly selected provider.
Invitations require acceptance before membership begins. Studio staff changes
do not change that provider set. Booking errors use HTTP 409 for pending
photographer or studio invitations (`roster_pending`), an outside or departed provider
(`roster_ineligible`) and a second effective contract (`provider_already_booked`).
Only cancellation or rejection releases a provider for another request.
New invitations and acceptance after locking return `roster_locked`.
Individual member removal, decline and revocation remain available. The existing Shoot Brief
version workflow continues independently on each booking.

Migration `20261218000300_package_search.sql` adds the read-only
`match_provider_packages` RPC used for package filters in all three provider
searches. One active, undeleted package must meet every specified `genre`,
inclusive integer VND `priceMin` and `priceMax`, and optional availability
condition. The displayed starting price is the lowest matching price. Provider
location, text and minimum rating are additional predicates before pagination.
Portfolio tag and style search retain their own semantics.

Use `availableDate` (YYYY-MM-DD in Asia/Ho_Chi_Minh, today through day six),
`availableHour` (09, 11, 13 or 15), or both. Either requires public availability
and a future start with one eligible photographer continuously free for the
full package within the public 09:00–17:00 day. Omit both to skip schedule
matching. Invalid filters return 400. No schedule details or reservations
are returned. Resource allocation and final conflict checks occur at booking.

Public provider searches (`GET /v1/explore`, `/v1/photographers`, `/v1/studios`)
match the full provider contact email when `q` is an email address. Studio managers
can POST `{ email }` to `/v1/studios/:id/invitable-photographers` to find eligible
photographers by verified sign-in email. Project membership also uses verified
sign-in email when the owner supplies `{ email }`. Email matching ignores case,
and results omit the matched address.
The project page shows existing details and members; project settings manage
access and deletion. Concept generation, the planning form, and the creative
assistant are no longer shown in the project page.

`GET /v1/bookings` includes `clientName` from the client's profile alongside each
authorized booking. Other booking responses may omit this additive field. The
shoot calendar displays only `confirmed` bookings, ordered by start time with
sequential numbering, the client name, and both endpoints of the scheduled range.
Calendar days and displayed times use Vietnam time (GMT+7); overnight shoots are
marked on every day they overlap, excluding a day starting exactly at the end time.
Other booking statuses remain available through the API and booking workspaces.

Providers can set `deliveryDays` and `highlightsDays` on a service or private
quote. These optional terms count days from the end of the shoot. A value of zero
means delivery at the end of the shoot. Bookings store the terms in the service
snapshot. The API calculates brief deadlines from those terms and the scheduled
end time in each proposed brief.

The booking end is the start plus the service's `durationMinutes`. Package
bookings use that duration once. Other billing units multiply it by the
booked quantity. Private quotes use the quoted quantity. The same calculation
applies to schedule and quantity proposals using the booking snapshot.

`GET /v1/bookings/:id/workspace` aggregates the authorized booking, project, room,
briefs, messages, decisions, milestones, gallery, selection, delivery, and review.
The workspace includes pending cancellation, gallery quota, revision limit and
feedback for authorized parties. Gallery, brief and delivery URLs are signed for
five minutes. Message attachments use authenticated Storage reads with current
membership and booking authorization.

Studio creation and photographer profiles accept an omitted or null `contactEmail`.
When supplied, the email must be valid and at most 254 characters long.

In a studio workspace, GET /v1/bookings?studioId={id} filters readable bookings
by studio before the 100-row limit and excludes the caller's own client bookings.
Adding studioStatus=pending requires manager access to that studio and lists
requests awaiting confirmation. Only managers can create studio packages, assign
the team, confirm bookings or edit studio profile images.

Only active photographers and current studio managers can create studios or receive
studio invitations. The photographer role requires a photographer profile. Booking-only
customers are excluded from member searches, invitation notifications and pending
invitation lists. They cannot accept or decline prior invitations. A manager can still
revoke a pending invitation. Public studio discovery and booking remain available.

Studios have a unique `userName` in the studio namespace. The format matches
account usernames. Creation accepts an optional handle and generates one when
omitted. Managers can PATCH `/v1/studios/:id` with just `userName`. Duplicate
handles return 409 `user_name_taken`. Public clients can resolve visible studios
via `GET /v1/studios/by-username?userName=...` or the existing UUID endpoint.
Changing a username keeps the UUID stable and releases the previous handle.

On confirmed and in-progress studio bookings, managers can send optional
`resourceIds` to `POST /v1/bookings/:id/team` with the team, version and reason.
Omitting the field preserves reservations. An empty list releases them.
The server reserves the team and resources in one transaction for the booked interval.

For a selected photo replacement, the provider sends the unmodified image to
`POST /v1/uploads?bucket=gallery-previews&scopeId=<booking>&retouchRound=<round>`
in a draft retouch round after round one. The response contains only the preview.
Client approval prepares the latest original for each selected photo in the current
delivery if the entire set is present and no manual delivery exists. Link-only
selections, Drive revisions and older proofs without originals require manual
delivery. The provider still confirms delivery. Portfolio use requires separate
client consent per delivered photo after completion.

For manual original deliveries, the provider requests a signed upload ticket from
`POST /v1/bookings/:id/delivery-upload`, uploads a JPEG, PNG, WebP, supported RAW
or ZIP file up to 50 MiB to private storage, and registers the file and size via
`POST /v1/bookings/:id/deliveries`. Both routes check provider access and the
current round. Registration verifies the stored file size, path and content type.

Image uploads through the API use Sharp to verify bytes, correct orientation, normalize
WebP, and create paired thumbnails. Storage path ownership is rechecked when the
file is registered. JPEG, PNG and WebP images may have up to 40 million decoded
pixels. The input limit is 50 MiB for portfolio images, brief references and Shoot
Room or Conversation images, and 25 MiB for other API image uploads, including
image deliveries. Both upload paths preserve the bytes of final files. Clients
can download the signed originals individually or bundle them locally as a ZIP.
Normalized
previews are at most 1280 px and thumbnails at most 320 px, with a 2 MiB limit
per stored object. This image conversion route accepts no RAW files or arbitrary remote image URLs.

Portfolio image registration and metadata updates accept captions up to 300 characters after trimming leading and trailing whitespace. Both routes return HTTP 400 with a validation detail for the `caption` field and reason `too_big` when the caption exceeds that limit. The editor keeps the entered text available for correction.

### Photographer detail by display name

`GET /v1/photographers/:id` accepts a photographer UUID or a URL-encoded display
name. `GET /v1/photographers/by-name?displayName=...` explicitly selects name
lookup and also supports names such as `me`, UUID-shaped names and names that
are long when URL-encoded. The lookup trims outer whitespace and matches case
and accents exactly against the public photographer profile.

Both forms return the same provider detail. A missing public name returns 404.
Multiple visible photographers with the same name return
`409 photographer_display_name_ambiguous`. Use a photographer UUID to select
one of those profiles.

### Booking completion

Moving a booking to `delivered` starts a 168-hour deadline using database time.
The worker checks for due bookings every 30 seconds, including without an AI key.
Automatic completion closes the Shoot Room and records a system audit event.
Delivery access is preserved, and the client may submit one review after completion.
The system does not submit a review.

Participants can read the deadline or paused time in the authorized booking
response. System administrators can list managed bookings with
`GET /v1/admin/booking-completions?page=1` and place or release a hold with
`PATCH /v1/admin/bookings/:id/completion-hold` using `{hold, version, reason}`.
A hold pauses automatic completion and retains the remaining time. Releasing it
sets a new deadline from the remaining time. Manual client confirmation remains
available during a hold. Admin reasons and timestamps are recorded in the private
audit table. Bookings already delivered when the migration runs are left eligible
for manual confirmation and require an explicit data migration to schedule.

Apply the completion migration before starting the worker or using the live
completion screens. Account bookings are under `/bookings`. Existing
`/bookings/live` links remain available. The administrator queue is at
`/admin/booking-completions`.

The Booking disputes screen retains the same URL. Held bookings sort first.
Only system administrators receive the hold and release history in
`interventions`, including the reason and timestamp. Read-only viewers still
receive the booking state. Report list and detail responses include a derived
`awaitingVerification` flag on open reports with a deferred decision. The report
queue remains limited to the latest 100 rows.

### Portfolio image order

Verified portfolio managers can call `POST /v1/portfolio-images/:id/cover`
with `{}` or `POST /v1/portfolio-images/:id/move` with a `direction` of
`earlier` or `later`. Both return 204 on success. The first visible photo is
the cover. Moving a photo updates the order under the album lock. Neither
operation changes ownership, moderation visibility or stored bytes.

## Selected defaults and compatibility

The user explicitly authorized these implementation defaults on 2026-10-30;
that is not evidence of named team reviewers' approval.

- Draft question 1: explicit authenticated POST /me, normalized unique username,
  idempotent same-user retry. GET /me is read-only and reports `profile_required`.
- Questions 2/6: controlled genre/tone/setting/mood tags; generated and manipulated
  provenance labels remain visible. AI-generated concepts never become captured photos.
- Questions 9/11: retain the booking state machine and no cancellation fees.
  UC3 adds automatic completion and an administrator dispute hold.
  Room access belongs to client/current assignee/relevant current managers.
- Explore supports keyword search and catalog filters. Existing private search references expire after 24 hours.
- Question 18: selection rounds retain history. Mutual cancellation remains
  available through proofing until delivery.
- Each AI proposal is only a draft. Confirmation calls the normal booking, brief,
  or milestone service. It cannot bypass permissions, availability, or state checks.

## Failure and privacy limits

Public discovery displays database-backed portfolio photographs, descriptions and assigned tags.
`GET /v1/portfolios` accepts `genre`, `tag` (slug), `q` (literal substring of title or description),
`sort` (`newest`, `oldest`, `name`), `page` and `pageSize`. Ordering includes an ID tie-breaker.
Responses include visible-image tags with optional Vietnamese names and taxonomy categories.
Public photo listings and album details can also return `thumbnailUrl` for grid images. The
`url` field still serves the full-size photo. The media endpoint uses the same visibility check
for both sizes and falls back to the full-size image for legacy uploads without thumbnails.
Anonymous Cloud reads retain RLS, publication, deletion and hidden-image checks; direct PostgreSQL
reads apply the same visibility conditions. Existing schemas without extended taxonomy columns
retain their original kind/name labels. The optional photo discovery indexes are in
`20261203000500_photo_discovery_indexes.sql`.

The browser has no role switcher, seeded fallback state or simulated workflow. Existing account
routes use authenticated APIs. Bookings include a month calendar and owned schedule blocks;
the notification bell uses the same account feed as the notification page. Home at `/home` presents the twelve genres with two fixed, browser-cached WebP samples per genre. `/explore` searches the catalog and `/photographers` and `/studios` open their respective directories. The search and genre pages load subsequent results as needed. Album and photo cards show attribution and available metadata. The compact chat panel expands to `/messages` with the selected conversation and draft. Direct messages and confirmed booking rooms have separate lists.

Unknown paid-provider outcomes remain uncertain and are not automatically repeated.
The worker rechecks project access before reading private inputs. Originals are
preserved when generating edited derivatives. AI secrets remain server-only.

Reassignment rechecks current access on API, authenticated Storage and Realtime
requests. Issued short-lived gallery, reference and delivery URLs remain valid
until expiry. The portfolio media API rechecks publication and image visibility
for each managed Storage object. Legacy external image URLs retain the external
host's own access policy.

Model availability and human review of generated outputs require
a configured, budgeted Gateway key. No mocked AI output is used as a substitute.
