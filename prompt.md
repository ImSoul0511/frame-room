# FrameRoom — Comprehensive Functional Recovery, Workflow Refinement and UI/UX Improvement

## 0. Objective

Perform a comprehensive improvement pass on the existing FrameRoom application based on the following 24 product feedback items.

This is not a greenfield implementation. FrameRoom already contains substantial functionality, established business rules, database relationships, authorization mechanisms, and previously implemented UI improvements.

Several reported issues appear to be regressions introduced during previous implementation or refactoring passes.

Your responsibilities are to:

- Inspect the current repository and understand its actual architecture.
- Identify root causes rather than applying superficial patches.
- Recover missing or broken functionality.
- Complete incomplete business workflows.
- Improve UI/UX consistency across personal, studio, and administrative workspaces.
- Preserve previously approved business decisions.
- Implement, test, and visually verify the requested improvements.

Do not merely produce an implementation plan. Execute the work after the initial audit, except where an unresolved business decision genuinely blocks implementation.

No specific subagent allocation or model selection is required.

---

# PHASE 0 — Repository Audit and Implementation Planning

Before modifying code:

1. Read AGENTS.md, project context files, architecture documentation, existing specifications, and relevant implementation notes.
2. Inspect the current working tree and recent Git history.
3. Identify previously implemented features that may have disappeared during refactoring.
4. Inspect the actual frontend components, routes, API contracts, database schemas, migrations, authorization policies, and storage implementation.
5. Compare the current booking lifecycle against the older FrameRoom Use-case Specification v1.3, particularly UC1, UC2, and UC3.
6. Identify differences between the old specification and newer approved business decisions.
7. Build a dependency-aware implementation plan covering all 24 feedback items.

For each issue, determine whether it is:

- A functional regression.
- An incomplete implementation.
- A routing or state-management bug.
- A presentation-layer problem.
- An authorization problem.
- A genuinely new capability.

Do not recreate functionality that already exists but is incorrectly exposed or connected.

Prioritize the latest explicitly approved business decisions over outdated specifications.

Preserve unrelated working-tree changes.

---

# PHASE 1 — Media Infrastructure and Upload Lifecycle

## MEDIA-01 — Audit Image Upload, Storage and Google Drive Integration

Perform this audit before implementing photo proofing, upload cancellation, or the Portfolio Composer redesign.

Inspect how the application currently handles:

- Reference images.
- Chat attachments.
- Portfolio images.
- Booking preview images.
- Client-selected retouch images.
- Edited photo revisions.
- Final delivery assets.
- Images copied into portfolios through customer consent.

Determine:

- Where actual files are stored.
- Whether uploads go directly to Supabase Storage or through the API.
- Whether signed upload URLs are used.
- How upload completion is recorded.
- How image metadata and storage object references are persisted.
- How thumbnails and optimized previews are generated.
- Whether upload progress and cancellation are supported.
- How orphaned files and failed uploads are handled.
- How authorization and Storage RLS protect private booking assets.
- How AI-based photo grouping is connected to the workflow.
- Whether Google Drive integration uses an actual Google Drive API, OAuth authorization, external links, or another mechanism.
- Which delivery asset types support image-level interaction.
- How portfolio consent interacts with delivered assets.

Produce a concise architecture audit with relevant source file references.

### Google Drive direction

Distinguish interactive image workflows from external file delivery.

FrameRoom-managed images should support applicable image-level operations, including:

- Previewing.
- Selection.
- Annotation.
- Retouch feedback.
- Image grouping.
- Portfolio consent.

External Google Drive links may serve as delivery references for high-resolution images, RAW files, ZIP archives, or other supported deliverables.

Do not assume that external Drive links provide individual image selection or annotation capabilities.

Do not introduce Google Drive OAuth, Drive API integration, or a new storage provider unless explicitly required and approved.

Preserve existing supported delivery mechanisms.

## UPLOAD-01 — Cancel In-progress Image Upload

Users currently cannot reliably cancel image uploads after they have started.

Implement a consistent upload lifecycle across applicable image-upload workflows.

Support the following states:

- Queued.
- Uploading.
- Uploaded.
- Failed.
- Cancelled.

Requirements:

- Allow users to remove queued files.
- Allow users to cancel individual active uploads.
- Support cancelling all pending and active uploads in a batch where appropriate.
- Do not cancel unrelated files when one file is cancelled.
- Preserve successfully uploaded files unless the user explicitly removes them.
- Allow failed uploads to be retried or removed.
- Distinguish cancellation from failure.
- Show actual upload progress when available.
- Use an indeterminate progress indicator when exact progress is unavailable.
- Prevent cancelled uploads from being attached to published content.

Inspect whether AbortController, XMLHttpRequest cancellation, or the existing upload library's cancellation mechanism is appropriate.

Handle cancellation races safely, including cases where an upload finishes immediately before cancellation.

Clean up temporary or orphaned storage objects only when it is safe to do so.

Never delete files still referenced by projects, deliveries, portfolios, messages, or other legitimate records.

Apply the shared mechanism to relevant portfolio, booking, reference-image, and chat upload flows.

---

# PHASE 2 — Shoot Brief Revision Workflow

Treat BKG-07, BKG-08, BKG-11, and BKG-12 as one coherent workflow.

## BKG-07 — Request Shoot Brief Revision Not Working

The photographer-side Request Brief Revision action is visible but does not work.

Investigate:

- Event handlers.
- Modal state.
- Disabled conditions.
- Role and lifecycle permissions.
- API mutations.
- Notification generation.
- Error handling.

Restore the intended workflow:

1. Photographer or authorized studio representative reviews the proposed brief.
2. Photographer requests changes.
3. Photographer provides the requested revision details through the existing mechanism or an appropriate input dialog.
4. Client receives a clear notification.
5. Client submits a revised brief.
6. Photographer reviews the new version.

The photographer must not directly modify client-owned shoot requirements.

Preserve existing negotiation rules.

Prevent duplicate requests and provide clear success or failure feedback.

Do not silently expose an action that cannot be performed.

## BKG-08 — Complete Shoot Brief Editing Form

The current Edit Shoot Request modal exposes an incomplete subset of brief information and renders reference images at excessive dimensions.

Compare:

- Original booking creation form.
- Current Shoot Brief display.
- Existing BriefVersion model.
- Revision form.
- Revision API contract.
- Actual field-level permissions.

Ensure every legitimately editable field is available and correctly initialized from the relevant brief version.

Inspect fields including:

- Shoot description.
- Photography category.
- Start and end times.
- Location.
- Participant count.
- Requested photo quantities.
- Retouched photo quantities.
- Photo selection quantities.
- Revision limits.
- Delivery requirements.
- Crew requirements.
- Supplementary services.
- Reference images.
- Agreed pricing and applicable negotiation fields.

Do not automatically make every field editable.

Fields restricted by the selected package, booking state, or existing business rules must remain restricted. Display them as read-only with explanations where useful.

Requirements:

- Preserve existing values when editing unrelated fields.
- Prevent missing form fields from overwriting stored data.
- Use a structured, responsive form layout.
- Standardize input and select heights.
- Keep multiline labels from misaligning controls.
- Display reference images as compact thumbnails.
- Support image preview, addition, removal, and upload cancellation where authorized.
- Keep the modal header and footer accessible while the form body scrolls.
- Provide field-specific validation errors.

Submitting a revision must create or update the appropriate proposed version according to the established versioning workflow.

Do not directly overwrite an already agreed brief.

## BKG-11 — Shoot Brief Version History Redesign

Replace the current deeply nested accordion layout with a structured version history interface.

Use a compact timeline or equivalent version list.

Each version should display available information:

- Version number.
- Creation date and time.
- Author.
- Actual agreement or confirmation status.
- Whether it is currently effective.
- Whether it is a pending proposal.
- A concise summary of changed fields.

Requirements:

- Sort versions newest first.
- Keep historical versions collapsed or summarized by default.
- Provide a dedicated read-only detail view.
- Provide version comparison.
- Allow users to view only changed fields or the complete version.
- Render reference images as thumbnails with full-size preview.
- Preserve historical data.
- Do not provide direct editing of historical versions.
- Do not introduce restoration actions that bypass the agreement workflow.

The newest version is not necessarily the currently effective version.

Clearly distinguish the effective agreement from pending proposals.

## BKG-12 — Highlight Changes in Newly Submitted Briefs

When a client submits a revised brief, the photographer must immediately understand what changed.

Do not require the photographer to manually compare entire historical versions.

Display the complete proposed brief using the existing structured brief layout, with changes highlighted directly in context.

Support:

- Changed values: previous value and proposed value.
- Added information.
- Removed information.
- Modified long-form descriptions.
- Added or removed reference images.
- Changed dates and times.
- Changed quantities.
- Changed supplementary services.
- Changed prices, when included in the actual versioned agreement.

Use accessible visual indicators in addition to color.

Provide a concise change summary, such as the number and names of changed fields.

Compare against the effective agreement when one exists. For initial negotiations without an effective agreement, use the appropriate previous proposal as the comparison baseline.

Implement a shared brief-diff mechanism for BKG-11 and BKG-12.

Compare normalized domain values rather than formatted display strings.

Do not treat irrelevant serialization differences as business changes.

### Notification behavior

Revision notifications should communicate that a new proposal requires review.

Avoid misleading messages such as "Booking updated" when the existing confirmed agreement has not changed.

Where supported, include:

- Proposed version number.
- Changed field summary.
- Correct booking and project references.
- Navigation to the pending revision.

### Agreement integrity

- Confirm the exact version being reviewed.
- Prevent stale-version acceptance.
- Preserve the effective agreement until the required parties accept the proposed revision.
- Preserve scheduling and availability validation.
- Prevent concurrent updates from corrupting agreement history.

---

# PHASE 3 — Booking Execution and Lifecycle Management

Treat BKG-09, BKG-10, and BKG-13 as one integrated booking execution workflow.

## BKG-09 — Restore Photo Proofing and Retouch Selection

The photographer currently lacks a clear working interface for sending preview images to the client for retouch selection.

The older UC3 specification already describes a proofing and approval workflow.

Determine whether the functionality exists but is hidden, disconnected, incomplete, or missing.

Restore or complete the following workflow:

1. Photographer completes the shooting work.
2. Photographer prepares and uploads preview images.
3. Photographer publishes the preview gallery for client selection.
4. Client reviews individual images.
5. Client selects images according to the agreed selection limits.
6. Client submits the selection.
7. Photographer receives the selected image list.
8. Photographer performs retouching.
9. Photographer submits edited images.
10. Client reviews edited results and requests permitted revisions if necessary.
11. Photographer delivers final products.
12. Client confirms completion or the existing automatic completion mechanism applies.

### Photographer interface

Provide an obvious entry point for:

- Uploading preview images.
- Viewing upload progress.
- Cancelling uploads.
- Managing preview images before publication.
- Viewing the number of uploaded images.
- Viewing the required or permitted selection quantity.
- Publishing the gallery for client selection.
- Reviewing the client's submitted selections.
- Uploading edited versions and final deliverables.

### Client interface

Provide:

- Responsive preview gallery.
- Full-size image viewing.
- Clear selection controls.
- Selected-image count.
- Remaining selection allowance.
- Appropriate annotation or feedback controls where supported.
- Selection confirmation.
- Clear submission status.
- Review of edited results.

Enforce the actual agreed selection rules on the backend.

Do not assume that all packages require exactly the same number of selected images.

Do not allow client selections to reference images outside the authorized gallery.

Preserve existing photo grouping, annotation, revision, delivery, and consent functionality.

Handle packages that do not require retouching or client selection according to their actual agreements.

## BKG-10 — Booking Progress Stepper

Introduce a clear workflow progress indicator for both clients and service providers.

Use a stage-based stepper rather than an arbitrary percentage-based progress bar.

The older specification describes the following main booking states:

- pending
- confirmed
- in-progress
- proofing
- delivered
- completed

Exceptional states include rejected and cancelled.

Verify the exact enum values and state machine currently used in the repository.

Do not blindly introduce replacement states based on the older specification.

### User-facing stages

Represent applicable workflow stages such as:

1. Negotiation.
2. Booking confirmed.
3. Shooting.
4. Preparing or sending preview photos.
5. Client photo selection.
6. Retouching and review.
7. Delivery.
8. Completion.

Use existing booking states, gallery states, revision states, timestamps, and delivery records to derive finer-grained presentation stages where possible.

Do not create a new database enum for every visual step unless genuinely necessary.

### Progress information

Display:

- Current stage.
- Completed stages.
- Upcoming applicable stages.
- Responsible party.
- Next required action.
- Relevant deadline.
- Current revision round where applicable.
- Exceptional conditions such as overdue work, pending cancellation, or dispute hold.

The next action must depend on the authenticated user's actual role and permissions.

A client waiting for photographer work should see an explanatory waiting state, not an unauthorized action button.

### Multiple bookings per project

Progress must be tracked independently for each booking.

Do not represent a multi-photographer project using one photographer's booking status.

The project overview may display:

- Number of completed bookings.
- Number of ongoing bookings.
- Individual provider progress summaries.

Do not present a fabricated percentage of total project work.

### Automatic completion

Inspect the existing automatic completion mechanism.

The older specification defines a 168-hour completion window after delivery, with dispute holds pausing the remaining time.

Preserve the currently approved implementation.

Display the actual remaining completion time when supported.

Do not create an independent frontend countdown that contradicts backend deadlines.

## BKG-13 — Early Stage Advancement

Users must be able to advance to the next applicable workflow stage when their current work is completed early.

Deadlines should not unnecessarily prevent early completion.

Examples:

- Photographer finishes the shoot before its scheduled end.
- Photographer prepares preview images before the submission deadline.
- Client submits photo selections before the selection deadline.
- Photographer finishes retouching early.
- Photographer delivers completed products before the delivery deadline.

### Required behavior

Allow early advancement through valid domain actions, such as:

- Start shoot.
- Finish shoot.
- Publish preview gallery.
- Submit photo selection.
- Submit edited photos.
- Deliver final products.
- Confirm completion.

Do not implement a generic unrestricted "Next stage" mutation.

Every transition must enforce:

- Correct role.
- Current lifecycle state.
- Required prerequisites.
- Applicable agreement conditions.
- Existing cancellation and dispute restrictions.

Do not allow photographers to confirm completion on behalf of clients.

Do not allow proofing before the required shooting stage has been legitimately reached.

Do not allow retouching to bypass required client selections.

Do not allow final delivery to bypass required deliverables or applicable approval rules.

Non-applicable stages may be skipped only when the confirmed agreement supports that behavior.

### Actual versus agreed timing

Distinguish:

- Scheduled start and end times.
- Actual workflow event timestamps.
- Agreed deadlines.
- Deadlines calculated from actual preceding events.

Early completion must not silently overwrite the agreed schedule.

Preserve the actual reference event of each deadline calculation.

Do not automatically shorten fixed contractual deadlines merely because a previous stage finished early.

Audit existing start-time restrictions and distinguish early completion from permission to begin a shoot before its agreed start time.

Record valid transitions and notify the appropriate participants.

Prevent duplicate or out-of-order transitions.

---

# PHASE 4 — Booking Interface Consistency

## BKG-14 — Booking Creation Layout Optimization

The booking creation page uses an excessively narrow centered form inside an already constrained personal workspace layout.

The page wastes available desktop width and forces large headings to wrap unnecessarily.

Inspect:

- Nested layout containers.
- max-width constraints.
- Workspace wrappers.
- Grid and flex sizing.
- Decorative page banners.

Redesign the page using the available content area more efficiently.

Preferred desktop layout:

- Compact page header with back navigation.
- Main booking form occupying approximately 60–65% of the available content width.
- Package and pricing summary occupying the remaining width.

The main form should contain the existing applicable booking fields.

The summary should display actual available information:

- Selected provider.
- Selected package.
- Pricing unit.
- Quantity.
- Supplementary services.
- Estimated or agreed price as appropriate.
- Existing submission action.

A sticky summary may be used if it improves usability without causing viewport or scrolling problems.

Requirements:

- Remove the oversized decorative banner.
- Avoid unnecessary title wrapping.
- Align related controls.
- Standardize field heights.
- Display errors near their corresponding fields.
- Preserve all existing validation.
- Preserve date, duration, availability, quantity, and pricing calculations.
- Preserve PRJ-03 team-lock confirmation behavior.
- Collapse into a logical single-column layout on mobile.

Do not stretch every individual input unnecessarily.

## BKG-15 — Studio Booking Detail Layout Consistency

The Studio booking detail interface currently renders brief information as an unstructured vertical list, unlike the improved personal booking interface.

Investigate missing styles, inconsistent component usage, and duplicated implementations.

Use shared booking presentation components across:

- Client personal workspace.
- Photographer personal workspace.
- Studio workspace.

Shared components should cover applicable functionality:

- Booking summary.
- Booking status.
- Booking progress stepper.
- Shoot Brief display.
- Brief revision review.
- Version history.
- Photo proofing.
- Retouch review.
- Delivery.
- Contextual actions.

Requirements:

- Use consistent grids and information grouping.
- Align labels, values, and icons.
- Present photo quantities and revision limits in compact aligned groups.
- Standardize confirmation and rejection buttons.
- Use available studio content width effectively.
- Preserve role-specific actions and permissions.
- Preserve studio assignment functionality.
- Preserve studio context during navigation and mutations.

Do not introduce separate duplicated implementations for every role when shared presentation components are appropriate.

Shared presentation must not imply shared authorization.

---

# PHASE 5 — Project Management

## PRJ-04 — Project Team Lock Confirmation Dialog UI

The team-lock confirmation dialog has inconsistent button heights, shapes, alignment, and insufficient spacing.

Refine the dialog.

Requirements:

- Use consistent button heights and border radii.
- Clearly distinguish primary and secondary actions.
- Align footer actions consistently.
- Improve spacing between warning content and actions.
- Use concise, understandable warning text.
- Use consistent Vietnamese terminology instead of mixing untranslated booking terminology unnecessarily.

Suggested Vietnamese content:

**Chốt đội ngũ dự án?**

Danh sách nhiếp ảnh gia sẽ được khóa vĩnh viễn sau khi tạo yêu cầu đặt chụp đầu tiên.

Bạn vẫn có thể tạo và hiệu chỉnh lịch chụp cho những nhiếp ảnh gia đã tham gia, nhưng không thể bổ sung hoặc thay thế nhiếp ảnh gia khác.

Actions:

- Quay lại.
- Chốt và tạo yêu cầu đặt chụp.

Preserve the approved PRJ-03 business rules.

### PRJ-03 invariants

- Resolve pending photographer invitations before locking the team.
- Lock the roster atomically when the first booking is successfully created.
- Failed booking creation must not lock the roster.
- Prevent new or replacement photographers outside the locked roster.
- Allow eligible existing roster members to receive their permitted bookings.
- Prevent duplicate effective bookings.
- Preserve legitimate booking revision and cancellation behavior.
- Do not unlock the roster after rejection, cancellation, or completion.
- Preserve legitimate access revocation without allowing roster expansion.
- Keep internal studio staffing separate from client-selected provider eligibility.

This task must not weaken or redesign the approved team-lock policy.

## PRJ-05 — Project Booking Detail Navigation Not Working

The View Booking action inside the project's booking list currently does not work.

Inspect:

- Link targets.
- Event handlers.
- Route parameters.
- Booking identifiers.
- Query parameters.
- Selected booking state.
- Project–Booking relationships.
- Authorization checks.

Ensure each action opens the correct associated booking.

Do not always select the first booking in a multi-booking project.

If the existing architecture displays booking details within the project route, correctly activate the relevant booking and bring its details into view.

If it uses a separate booking route, preserve that architecture.

Requirements:

- Correct booking selection.
- Reliable direct URL access.
- Correct browser history behavior.
- Appropriate back navigation.
- Personal and studio context preservation.
- Clear error states for unavailable or unauthorized bookings.

## PRJ-06 — Restore Project Archiving

The project archiving functionality has disappeared during previous implementation or refactoring.

Inspect Git history, schema, API routes, and existing UI components to recover the original implementation.

Restore:

- Archive Project action.
- Access to archived projects.
- Unarchive action where supported.
- Appropriate archive indicators and filtering.

Prefer placing archive actions in a contextual project menu or the appropriate project settings area.

Archiving must not:

- Delete the project.
- Delete booking history.
- Delete delivered images.
- Delete brief versions.
- Unlock the project roster.
- Silently revoke legitimate access.
- Change booking lifecycle states.

Preserve the existing archive semantics.

Per-user or per-workspace archiving is preferable if supported by the original design, so one participant's archive action does not unexpectedly hide work from another participant.

If the existing implementation uses project-wide archiving instead, do not silently replace its semantics. Report the discrepancy and request a business decision if necessary.

## PRJ-07 — Direct Project Conversation Access

Project detail pages currently lack a direct entry point to their associated work conversation.

Add a clearly visible action in the project header.

Suggested Vietnamese label:

**Trao đổi dự án**

Preferred behavior:

- Open the existing floating chat interface.
- Select the appropriate work conversation.
- Allow expansion into the full-page messaging interface.
- Preserve the current project page and its scroll position where possible.

Display unread counts if reliable data is available.

Inspect whether work conversations are scoped to projects, bookings, or both.

For multi-booking projects, resolve the correct authorized conversation rather than automatically opening the first room.

If multiple legitimate work conversations exist, provide an appropriate selection mechanism.

Requirements:

- Do not create duplicate rooms.
- Do not expose conversations to unaccepted invitees.
- Do not bypass room membership authorization.
- Preserve studio context.
- Handle unavailable rooms gracefully.
- Reuse existing messaging components.

---

# PHASE 6 — Messaging Experience

## MSG-07 — Service Package Rich Preview

When users select Ask About Package, the current composer inserts a raw /services/... URL.

After sending, the message displays only a generic View Package link.

Replace this with a compact service-package attachment experience.

### Before sending

Display an attachment preview containing available information:

- Package name.
- Provider name.
- Price.
- Pricing unit.
- Duration.
- Category when useful.

Requirements:

- Do not insert raw technical URLs into the generated message text.
- Keep the inquiry text editable.
- Allow removal of the package attachment before sending.
- Keep the preview compact in floating chat.

### After sending

Render a rich package card inside or alongside the message bubble.

Provide a clear View Package Details action.

The recipient should understand which package is being discussed without opening its detail page.

Use actual package information.

Inspect the existing message schema before deciding whether structured attachments or an existing reference mechanism should be used.

Prefer stable package references and appropriate historical display information.

Do not misrepresent an old inquiry as having been sent with a newly changed package price.

Handle inactive, archived, deleted, and inaccessible packages gracefully.

Maintain compatibility with legacy messages containing service-package links.

Enforce existing package visibility and access rules.

## MSG-08 — Full-page Messaging UI Redesign

The full-page messaging interface currently appears visually incomplete and lacks a coherent chat layout.

Redesign it as a professional messaging workspace while preserving FrameRoom's visual identity.

### Conversation sidebar

Provide:

- Clear conversation list header.
- Conversation search where supported.
- Consistent Personal and Work Groups tabs.
- Fixed-size avatars.
- Display names.
- Last-message previews.
- Last activity timestamps.
- Unread indicators when available.
- Clear selected-conversation state.

Do not fabricate last-message previews or unread counts.

### Conversation header

Distinguish:

- Personal conversations.
- Project or booking work groups.
- Froom assistant.

Display relevant context and authorized navigation actions.

Do not show a generic Online indicator for a work group without meaningful presence data.

### Message timeline

- Use appropriate spacing and bubble widths.
- Group consecutive messages from the same sender where practical.
- Reduce redundant avatars, sender names, and timestamps.
- Preserve message ordering.
- Support image previews and existing attachments.
- Maintain scroll position when older messages load.
- Avoid unnecessary full conversation reloads.
- Handle empty conversations intentionally.

### System messages

Render existing business events as contextual system messages or compact event cards.

Applicable examples:

- Booking confirmed.
- New brief revision submitted.
- Brief revision requested.
- Preview gallery published.
- Client selection submitted.
- Final products delivered.
- Booking completed.
- Booking cancelled.

Provide meaningful navigation actions when the event contains a valid authorized reference.

Do not invent events unsupported by the actual business workflow.

### Composer

- Standardize input and action-button dimensions.
- Auto-grow the textarea to a reasonable maximum height.
- Use internal scrolling after reaching that limit.
- Preserve attachment handling.
- Integrate service-package previews.
- Integrate upload cancellation.
- Preserve drafts where already supported.

### Layout

- Add appropriate spacing between global navigation and the messaging workspace.
- Constrain the messaging workspace to the available viewport.
- Keep the conversation header and composer accessible.
- Allow independent scrolling of the conversation list and message timeline.
- Support responsive mobile navigation.

Reuse message rendering and composer components between floating chat and full-page messaging where appropriate.

## MSG-09 — Pin Froom Assistant

Froom must always appear at the top of the Personal conversation list.

Requirements:

- Keep Froom above ordinary conversations.
- Do not reorder Froom based on recent activity.
- Display Froom even when no personal conversations exist.
- Do not duplicate Froom in the ordinary conversation list.
- Do not expose ordinary conversation deletion, archiving, or unpinning actions for Froom.
- Preserve the normal ordering of other conversations.
- Apply consistently to floating chat and full-page messaging.

Prefer a fixed assistant entry in the UI rather than unnecessary database-backed pinning.

Preserve existing assistant functionality and access rules.

---

# PHASE 7 — Admin Portal and Moderation

## ADM-01 — Content Moderation Interface Redesign

The independent Admin Portal exists, but the content moderation interface is not sufficiently structured for administrative work.

### Moderation queue

Improve the report list into a clear moderation queue.

Where supported by existing data, provide:

- Pending report count.
- Reports awaiting verification.
- Resolved report count.
- Status filters.
- Content-type filters.
- Report-reason filters.
- Report search.
- Reported content identity.
- Submission date.
- Actual report status.

Separate content reports and review reconsideration requests into appropriate tabs or clearly organized views.

Use real backend data only.

Do not introduce unsupported moderation statuses.

### Report detail

The current narrow report modal renders long bold image descriptions and oversized images, pushing moderation controls below the visible area.

Replace it with a wider responsive drawer, detail workspace, or equivalent structured review interface.

Preferred desktop layout:

- Reported content preview on one side.
- Report metadata and decision controls on the other.

Display applicable information:

- Report reason.
- Reported content type.
- Reported image or album.
- Original content description.
- Reporter notes.
- Submission timestamp.
- Content owner.
- Reporter identity where authorized.
- Current report status.
- Existing moderation history.

Requirements:

- Preserve image aspect ratio.
- Constrain preview dimensions.
- Support opening larger image previews.
- Do not render entire descriptions in bold.
- Distinguish reported content from reporter allegations.
- Keep decision controls easily accessible.
- Preserve required decision reasons.
- Clearly distinguish ordinary and destructive actions.
- Require appropriate confirmation for content-hiding actions.
- Preserve read-only behavior for resolved reports where applicable.

Do not automatically delete content merely because it has been reported.

Preserve moderation authorization, auditability, and existing decision semantics.

## ADM-02 — Booking Dispute Management

The current Admin navigation contains a section called Booking Completion / Hoàn tất lịch chụp.

This naming incorrectly suggests that administrators participate in ordinary booking completion.

Audit the actual functionality of this section.

If its primary responsibility is dispute holds and administrative intervention, rename and reorganize it as:

**Booking Disputes / Tranh chấp lịch chụp**

Ordinary booking completion should remain the responsibility of:

- Client confirmation.
- The existing automatic completion mechanism.

Administrators should intervene only through their authorized exception-handling capabilities.

Where supported, display:

- Bookings requiring intervention.
- Dispute or hold reason.
- Relevant participants.
- Delivery status.
- Remaining automatic completion time.
- Hold status.
- Administrative intervention history.

Preserve existing hold and release operations.

Do not introduce an unrestricted administrator action to complete bookings on behalf of clients.

Preserve the approved automatic completion and dispute-hold timing rules.

If the current section contains other legitimate administrative capabilities, report them before removing or renaming functionality in a misleading way.

Keep the Admin Portal independent from ordinary user and studio workspaces.

---

# PHASE 8 — Portfolio Experience Redesign

Treat PORT-01 and PORT-02 as one coherent publishing and viewing experience.

Use Facebook's ordinary photo-post interaction model as a UX reference, not as a requirement to clone Facebook's visual identity or unrelated social features.

## PORT-01 — Portfolio Composer Redesign

The current portfolio creation workflow does not allow users to reliably remove images after adding or uploading them.

Redesign the experience around a proper post composer.

### Reference publishing workflow

A typical photo-post publishing workflow is:

1. Open the composer.
2. Enter post content.
3. Select one or more images.
4. Preview selected images.
5. Add, remove, or reorganize images.
6. Configure applicable post information.
7. Review the result.
8. Publish.
9. View the published post.
10. Edit or remove published content according to permissions.

Adapt this workflow to FrameRoom's portfolio domain.

Do not implement an unnecessary multi-step wizard.

### Composer capabilities

Preserve or provide the appropriate existing capabilities:

- Portfolio title.
- Portfolio description.
- Photography categories.
- Tags.
- Multiple image selection.
- Image previews.
- Per-image descriptions.
- Cover image selection.
- Image ordering.
- Draft management.
- Publication.
- Editing published portfolios.

### Image management

Users must be able to:

- Remove a selected image before upload.
- Cancel an active upload.
- Remove an uploaded image from a draft.
- Retry failed uploads.
- Add more images.
- Change image order where supported.
- Select or replace the cover image.
- Remove individual published portfolio images when authorized.

If the current cover image is removed, handle cover reassignment according to existing portfolio rules.

Do not leave a broken cover reference.

Clearly distinguish:

- Local selected files.
- Uploading files.
- Uploaded draft assets.
- Published assets.
- Failed or cancelled uploads.

Uploading an image must not automatically publish it.

### Draft and publication behavior

- Preserve existing draft semantics.
- Provide clear publish and save actions.
- Prevent publication while required uploads are incomplete.
- Prevent duplicate submissions.
- Display useful validation errors.
- Warn about discarding unsaved changes where appropriate.
- Preserve successfully uploaded draft content after recoverable failures.

Do not expose unsupported privacy or publication settings.

### Ownership and consent

Preserve all existing portfolio consent rules.

Removing a portfolio image must not delete:

- The original booking image.
- A delivered customer asset.
- Another user's portfolio image.
- Shared storage objects still referenced elsewhere.

Do not treat permission to publish a customer image as unrestricted ownership of the source asset.

Apply consistently to personal photographer and studio portfolio management.

## PORT-02 — Portfolio Post and Photo Viewer Redesign

Redesign how portfolio posts and individual images are displayed.

The current individual photo detail page uses an oversized image-and-metadata layout with unnecessary whitespace and generic headings.

### Portfolio post presentation

Present published portfolios using a coherent post-card structure inspired by ordinary Facebook photo posts.

Include actual available information:

- Author avatar.
- Photographer or studio name.
- Publication date.
- Portfolio title.
- Description.
- Relevant categories or tags.
- Photo collection.
- Contextual action menu.

Do not display empty or redundant headings.

Use adaptive photo layouts based on image count and aspect ratios.

Suggested patterns:

- One image: prominent single-image layout.
- Two images: balanced split layout.
- Three images: one prominent image and two supporting images.
- Four images: balanced grid.
- Five or more images: representative grid with a remaining-image count overlay.

Adapt these patterns to actual image dimensions.

Do not distort photographs.

### Photo Lightbox

Opening a photo should provide an immersive viewer instead of forcing users through a sequence of sparse detail pages.

Provide:

- Large image viewing area.
- Previous and next image navigation.
- Current image position and total image count.
- Keyboard navigation.
- Escape-to-close behavior.
- Touch navigation on mobile.
- Zoom where appropriate.
- Optional thumbnail navigation.
- Author information.
- Individual photo description.
- Parent portfolio information.
- Authorized contextual actions.

Preserve the full image aspect ratio in the detailed viewer.

Do not crop away photographic content merely to fill the viewport.

Use an appropriate dark viewing surface and preserve accessible text contrast.

On desktop, the metadata panel may appear beside the image.

On mobile, prioritize the image and use a responsive metadata area.

### Navigation

- Preserve direct photo URLs and deep links.
- Preserve browser history.
- Restore the previous page and scroll position when closing the viewer.
- Support direct URL entry without requiring an existing feed page.
- Preserve portfolio and studio context.

### Contextual actions

For authorized owners or managers, expose applicable existing actions such as:

- Edit portfolio.
- Manage photos.
- Change cover.
- Remove individual photos.
- Delete portfolio according to existing permissions.

For ordinary viewers, expose applicable actions such as:

- View author profile.
- View parent portfolio.
- Copy link.
- Report content.

Move report and management actions into appropriate contextual menus.

Do not introduce Like, Comment, Share, Story, or other unrelated social features merely because Facebook is used as a reference.

Apply the redesigned presentation consistently across:

- Home Feed.
- Photographer public profiles.
- Studio public profiles.
- Portfolio management.
- Portfolio detail views.
- Individual photo views.

Preserve existing publication visibility, moderation, and consent semantics.

---

# PHASE 9 — General UI and Notification Consistency

## NOTIF-01 — Notification Content Overflow and Formatting

Notification text currently contains concatenated titles and timestamps, clipped content, and poor metadata alignment.

Example:

"Còn dưới 1 giờ đến buổi chụp21:15..."

Inspect notification templates, localization interpolation, data formatting, and CSS.

Requirements:

- Separate title, body, event metadata, and notification creation time.
- Prevent timestamps from being concatenated directly into titles.
- Allow long content to wrap.
- Prevent horizontal overflow.
- Maintain appropriate padding around scrollbars.
- Use a compact unread indicator.
- Preserve accessible unread-state semantics.
- Standardize icon dimensions and spacing.
- Constrain dropdown height and allow internal scrolling.
- Preserve correct notification navigation.

Apply consistently to the notification dropdown and full notification page.

Audit all existing notification templates, not only booking reminders.

Distinguish:

- New booking proposals.
- Confirmed booking changes.
- Revision requests.
- Pending actions.
- System reminders.
- Actual lifecycle transitions.

Do not describe an unaccepted proposal as an already confirmed change.

## UI-01 — Remove Redundant Description Accordion

Simple description textareas are currently wrapped in unnecessary expandable sections with duplicated labels.

Requirements:

- Remove unnecessary accordion wrappers around ordinary description inputs.
- Remove redundant expand/collapse arrows.
- Remove duplicate Description labels.
- Display the textarea directly.
- Preserve field values and validation.
- Standardize borders, padding, focus rings, and border radii.

Review similar simple input fields for the same problem.

Do not remove useful accordions used for genuinely complex optional sections, version history, or other appropriate collapsible content.

---

# SHARED DESIGN AND ARCHITECTURE REQUIREMENTS

## A. Design system consistency

Reuse existing Astryx components and FrameRoom design tokens.

Standardize:

- Single-line input heights.
- Select heights.
- MoneyField dimensions.
- Button heights.
- Button border radii.
- Icon sizes.
- Avatar dimensions.
- Section spacing.
- Typography hierarchy.
- Card padding.
- Modal structure.
- Focus indicators.
- Validation states.
- Empty states.

Prevent inconsistent styling caused by mixing native controls, legacy components, and newer design-system components.

Fix shared root causes when safe rather than applying repeated local CSS overrides.

Scope shared fixes carefully to avoid unrelated regressions.

## B. Responsive behavior

Support desktop, tablet, and mobile layouts.

Prevent:

- Unnecessary horizontal overflow.
- Uncontrolled text wrapping.
- Misaligned form controls.
- Oversized avatars.
- Unconstrained images.
- Excessive whitespace.
- Redundant navigation.
- Inaccessible modal actions.
- Uncontrolled scrolling.

Verify both empty and populated interfaces.

Empty states must be intentionally designed rather than isolated text surrounded by excessive blank space.

## C. Localization and themes

Preserve English and Vietnamese localization.

Avoid hardcoded user-facing strings.

Use consistent business terminology.

Verify long translated labels.

Support both light and dark themes.

Do not rely on color alone to communicate important statuses, changes, or validation errors.

## D. Authorization and workspace isolation

Preserve separation between:

- Client personal workspace.
- Photographer personal workspace.
- Studio workspace.
- Independent Admin Portal.

Preserve existing role and permission boundaries.

Do not expose unauthorized actions through shared components.

Enforce important business restrictions on the backend and appropriate database mechanisms, not only through frontend visibility.

Preserve studio context during navigation, updates, messaging, and booking management.

## E. Data integrity

Preserve:

- Existing project and booking identifiers.
- Project membership history.
- Locked photographer rosters.
- Booking agreements.
- Brief versions.
- Gallery selections.
- Revision history.
- Delivery records.
- Portfolio consent.
- Moderation history.
- Storage references.
- Existing legitimate permissions.

Do not silently delete or fabricate records.

Prefer existing API contracts and schemas when sufficient.

When changes are genuinely necessary:

- Explain the architectural reason.
- Prepare safe migrations.
- Preserve backward compatibility where practical.
- Include migration and regression tests.
- Report existing inconsistent records rather than silently repairing them with invented relationships.

Do not modify hosted Supabase data or deploy without explicit authorization.

---

# IMPLEMENTATION ORDER AND DEPENDENCIES

Use the following dependency-aware sequence as the default.

## Wave 1 — Audit and functional recovery

- MEDIA-01.
- BKG-07.
- PRJ-05.
- PRJ-06.

Recover broken entry points and existing capabilities.

Complete the media architecture audit before implementing dependent media changes.

## Wave 2 — Agreement integrity

- BKG-08.
- BKG-11.
- BKG-12.

Complete the brief revision workflow and shared version-diff presentation.

## Wave 3 — Media and booking execution

- UPLOAD-01.
- BKG-09.
- BKG-13.
- BKG-10.

Establish reliable upload handling, restore proofing, validate lifecycle transitions, and derive the progress stepper from actual domain state.

## Wave 4 — Booking and project presentation

- BKG-14.
- BKG-15.
- PRJ-04.

Apply the completed shared booking components consistently across workspaces.

## Wave 5 — Messaging

- MSG-07.
- MSG-08.
- MSG-09.
- PRJ-07.

Implement a coherent messaging experience and direct project conversation access.

## Wave 6 — Portfolio publishing and viewing

- PORT-01.
- PORT-02.
- UI-01.

Reuse the shared upload lifecycle and preserve portfolio ownership and consent.

## Wave 7 — Administration and notifications

- ADM-01.
- ADM-02.
- NOTIF-01.

Complete administrative presentation and cross-workflow notification consistency.

Adjust the implementation order when repository findings justify it, but document significant deviations.

Do not postpone functional fixes merely to complete visual redesigns first.

---

# VERIFICATION REQUIREMENTS

## Functional regression testing

Add or update automated tests covering at least:

- Brief revision request.
- Complete brief editing.
- Version history preservation.
- Correct change detection.
- Acceptance of the correct brief version.
- Stale-version rejection.
- Project booking navigation.
- Project archiving and restoration.
- Team-lock invariants.
- Multiple bookings per project.
- Upload cancellation and retry.
- Cancellation race conditions.
- Storage reference integrity.
- Preview gallery publication.
- Client photo selection.
- Retouch workflow.
- Early stage advancement.
- Invalid lifecycle transition rejection.
- Final delivery.
- Automatic completion.
- Dispute holds.
- Project conversation access.
- Package message attachments.
- Legacy package-link messages.
- Froom ordering.
- Portfolio draft image removal.
- Published portfolio image removal.
- Portfolio cover consistency.
- Portfolio consent restrictions.
- Moderation permissions.
- Notification formatting and navigation.

## End-to-end workflow testing

Verify a complete client-to-photographer workflow:

1. Create a project.
2. Establish the eligible photographer roster.
3. Create the first booking and lock the roster.
4. Submit a shoot brief.
5. Request a revision.
6. Submit a revised brief.
7. Review highlighted changes.
8. Confirm the correct version.
9. Start the shoot.
10. Complete the shoot early when appropriate.
11. Upload and publish preview images.
12. Select images for retouching.
13. Submit edited results.
14. Complete applicable review rounds.
15. Deliver final products.
16. Confirm completion.
17. Archive the project.

Repeat relevant scenarios for studio-managed bookings.

Verify packages without retouching and other non-applicable stages.

Verify multi-booking projects without mixing individual booking state.

## Visual verification

Use Playwright or the repository's established browser-testing mechanism to inspect actual rendered interfaces.

Capture and inspect representative screenshots for:

- Booking creation.
- Personal booking details.
- Studio booking details.
- Brief revision dialogs.
- Brief history.
- Highlighted brief changes.
- Booking progress stepper.
- Photo proofing gallery.
- Upload progress and cancellation.
- Project header and conversation access.
- Full-page messaging.
- Floating chat.
- Service-package attachments.
- Froom ordering.
- Portfolio Composer.
- Published portfolio posts.
- Photo Lightbox.
- Admin moderation queue.
- Report detail interface.
- Booking dispute management.
- Notification dropdown.

Test:

- Light and dark themes.
- English and Vietnamese.
- Desktop and mobile viewports.
- Empty and populated states.
- Long names and descriptions.
- Missing optional information.
- Large image collections.
- Portrait, landscape, and panoramic images.
- Loading, success, failure, and disabled states.

Use isolated test fixtures rather than modifying real user data.

Do not consider a task complete merely because TypeScript compilation or linting succeeds.

Actually inspect rendered layouts and correct visible inconsistencies.

If visual verification cannot be performed, report that limitation explicitly.

---

# FINAL DELIVERY REPORT

At the end of implementation, provide a report containing:

## 1. Feedback completion matrix

Include all 24 issue IDs.

For each issue, report:

- Implementation status.
- Root cause.
- Changes made.
- Relevant files.
- Verification performed.
- Remaining limitations.

Use clear statuses such as:

- Completed and verified.
- Implemented but partially verified.
- Blocked by business decision.
- Blocked by technical dependency.
- Not implemented.

Do not mark unverified functionality as fully completed.

## 2. Architecture findings

Summarize:

- Actual image upload architecture.
- Actual Google Drive integration.
- Booking state machine.
- Gallery and retouch state transitions.
- Brief versioning model.
- Project–Booking relationships.
- Project archiving semantics.
- Work conversation scope.
- Shared UI component architecture.

## 3. Business-rule changes

Explicitly identify any changes to business behavior.

Distinguish previously approved decisions from new implementation assumptions.

Do not silently introduce new product policies.

## 4. Database and API changes

List:

- New or modified migrations.
- Schema changes.
- API contract changes.
- Authorization changes.
- Storage policy changes.
- Backward compatibility considerations.

## 5. Verification results

Report:

- Automated tests executed.
- Passed and failed tests.
- Build and type-check results.
- End-to-end verification.
- Visual verification evidence.
- Unverified scenarios.

## 6. Remaining decisions and limitations

Report any unresolved issues, blockers, architectural constraints, or business decisions requiring product-owner approval.

Do not hide incomplete work behind generic completion statements.

---

# COMPLETE ISSUE CHECKLIST

- [ ] MEDIA-01 — Audit upload, storage and Google Drive.
- [ ] UPLOAD-01 — Cancel in-progress image uploads.
- [ ] BKG-07 — Fix Request Brief Revision.
- [ ] BKG-08 — Complete Shoot Brief editing.
- [ ] BKG-09 — Restore photo proofing and retouch selection.
- [ ] BKG-10 — Booking progress stepper.
- [ ] BKG-11 — Brief version history redesign.
- [ ] BKG-12 — Highlight proposed brief changes.
- [ ] BKG-13 — Early stage advancement.
- [ ] BKG-14 — Booking creation layout.
- [ ] BKG-15 — Studio booking detail consistency.
- [ ] PRJ-04 — Team-lock confirmation dialog.
- [ ] PRJ-05 — Project booking detail navigation.
- [ ] PRJ-06 — Restore project archiving.
- [ ] PRJ-07 — Direct project conversation access.
- [ ] MSG-07 — Service-package rich previews.
- [ ] MSG-08 — Full-page messaging redesign.
- [ ] MSG-09 — Pin Froom assistant.
- [ ] ADM-01 — Moderation interface redesign.
- [ ] ADM-02 — Booking dispute management.
- [ ] PORT-01 — Facebook-inspired Portfolio Composer.
- [ ] PORT-02 — Portfolio post and Photo Lightbox redesign.
- [ ] NOTIF-01 — Notification formatting and overflow.
- [ ] UI-01 — Remove redundant description accordions.

Begin with the repository audit, establish the implementation plan, and proceed with implementation and verification.
