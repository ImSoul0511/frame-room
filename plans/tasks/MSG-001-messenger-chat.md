# MSG-001: Messenger-style direct chat

Status: In Review

## Scope

Refresh `/messages` with a conversation list, focused thread view, participant
initials, message bubbles, and a compact composer. Keep existing API, attachment,
realtime, and optimistic-send behavior.

## Progress

- [x] Add shared two-letter user initials and use them in chat, account, and people search.
- [x] Add desktop conversation-list and message-thread layout.
- [x] Add mobile thread navigation and responsive composer.
- [x] Send with Enter while preserving newlines with Shift+Enter.
- [x] Keep newest-message scroll behavior while preserving position when loading older messages.
- [x] Add matching English and Vietnamese interface strings.
- [x] Keep this change in frontend code; no database writes or schema changes.
- [ ] Verify appearance and keyboard interaction in a browser at 375px and 1280px.

## Data dependency

The conversation API currently supplies participant names but no avatar URL. The
interface therefore uses generated initials as the default avatar for every
participant. Showing uploaded profile photos requires the API to expose an approved
avatar URL in a later change.

## Verification

Not run. Browser and automated checks were not requested for this UI change.

## Shared studio inbox

- [x] Show customer conversations in the Studio inbox for current studio managers.
- [x] Reuse one conversation and message history for each customer and studio pair.
- [x] Display the studio name for direct studio replies, including existing messages.
- [x] Track unread customer messages per manager with the existing read state.
- [x] Verify the manager at 375px and the customer at 1280px in Chrome. All 13 messaging specs passed.
- [ ] Run `pnpm test:db` against a configured disposable test database to verify shared access for two managers and denial after membership removal.

## Booking invitations and chat reliability

- Booking creation writes a direct invitation in the booking transaction. The
  [backfill](../../supabase/migrations/20261212000100_booking_invitations_in_chat.sql)
  uses the original booking timestamps and can be replayed. Current chat access
  limits invitations to the customer and provider side.
- Sending a package or booking keeps the pending state visible. Viewing a quote
  clears its marker in that browser. The composer previews selected images and
  can retry an upload using the same file.
- Verified new and historical invitations, repeat writes, inbox read markers and
  outsider denial in isolated PostgreSQL. Browser checks cover the package send,
  booking success and failure, quote marker, and image preview and retry.
- Hosted Supabase replay and verification require a designated disposable Cloud
  project. The backfill has not been applied to the hosted database.
