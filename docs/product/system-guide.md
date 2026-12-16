# FrameRoom system guide

FrameRoom is a bilingual (English and Vietnamese) photography collaboration platform that connects clients, solo photographers, and studios in a single workflow: discover inspiration and providers -> prepare a Shoot Brief -> book a session -> collaborate in a Shoot Room -> select proofs -> receive final deliveries -> leave a review.

## Getting started and accounts

Anyone can browse published portfolios, public photographer profiles, and studio listings without signing in. To create projects, send messages, book shoots, publish portfolios, or leave reviews, sign up or sign in at `/auth`.

### Registration and onboarding

- Public onboarding lets new users start as a **client** or a **photographer** at `/auth` and `/onboarding`.
- Every account automatically has client capabilities (discovering providers, creating projects, messaging, booking, and reviewing).
- Photographers can choose one to five photography genres during signup and complete their public profile.
- Forgot password recovery is available at `/auth?mode=reset` (or `/reset-password`) using the account email address.
- Manage display name, avatar, and language preferences at `/profile` and `/settings`. Notifications are listed at `/notifications`.

### Language switching

- English is the default language; Vietnamese is selectable from the header language switcher or account settings.
- The chosen language persists in browser storage and keeps unsaved form inputs intact when switching.
- Dates, VND currency formatting, interface controls, and AI assistant responses follow the selected language.

## Roles and permissions

FrameRoom derives permissions from database records rather than display labels:

- **Anonymous visitor**: Can browse published portfolios, photographs, services, and public photographer or studio profiles. Cannot access private rooms, messages, or bookings.
- **Client**: Can search the catalog, create creative projects, message providers, request bookings, agree on Shoot Briefs, select proofs, download final deliveries, and review completed bookings.
- **Photographer**: Requires a photographer profile. Can publish portfolios and services at `/portfolio`, accept personal bookings, join one or more studios, and access assigned bookings.
- **Studio manager**: Derived from active studio membership (studios are providers, not separate logins). A photographer profile is required before creating a studio at `/studio`. Each active studio keeps at least one manager who can manage team members, invitations, studio services, resources, schedules, and studio bookings.
- **Display specialties**: Titles such as retoucher or art director are display specialties only and do not grant authorization roles.
- **System administrator**: Manually provisioned role for handling moderation reports and reviewing booking completions at `/admin` and `/admin/booking-completions`.
- **Removed or unassigned members**: Lose private access to studio management and private booking rooms immediately, while public catalog access and personal account data remain intact.

## Discovering photos, photographers, and studios

- **Home** (`/home` or `/`): Highlights curated photography genres and sample photographs.
- **Explore** (`/explore`): Search photographs, photographers, and studios by keyword, location (Vietnam localities), genre, or style. The `/search` route forwards queries to `/explore`.
- **Directories and genres** (`/photographers`, `/studios`, `/genres/:genre`): Browse providers and published collections by category.
- **Albums and photo details** (`/portfolios/:id`, `/photos/:id`): Inspect captions, tags, credits, usage notes, dimensions, and linked creator profiles.
- **Provider and service pages** (`/providers/:type/:id`, `/services/:id`): Review a photographer or studio profile, linked example albums, delivery terms, pricing, duration, and optional add-ons before requesting a booking.

## Creative projects and AI assistance

Clients and collaborators can plan shoots inside **Projects** (`/projects` and `/projects/:id`) before or alongside booking:

- Store shoot ideas, reference images, moodboards, and notes in one workspace.
- Invite project members to collaborate on the brief and visual direction.
- Use AI-assisted features (when configured by the platform) for concept generation, planning, image editing suggestions, and culling suggestions to help pick the best proofs.
- Any business change proposed by the project AI assistant requires explicit user confirmation and goes through normal authorization and state checks.

After a shoot is complete, open **Project settings** and choose **Archive project**.
The project moves from **Current** to **Archived** in your own project list.
Open it there to view its history or download delivered photos. Choose **Restore project**
on its card to return it to **Current**. Other participants keep their own view.

## Messaging and quotes

FrameRoom provides real-time messaging through the floating quick-chat launcher and the full `/messages` inbox:

- **Personal conversations**: Direct chats between a client and a solo photographer or studio managers.
- **Work groups**: Includes studio team conversations, active booking Shoot Rooms, and links to accessible project workspaces.
- **In-chat packages and quotes**: Using the **+** button in the message composer, providers can share available service packages or send a private custom quote. Clients can review received quotes and open a booking request directly from chat.

## Booking lifecycle and Shoot Brief

All bookings are tracked at `/bookings` and `/bookings/:id`:

1. **Request a booking**: Sign in, find a photographer at `/photographers` or studio at `/studios`, open a service and choose “Choose this service” (“Chọn gói này”). You can also start from a private chat quote. Choose an existing project or create one, describe the concept, select a future start time, check the price and click “Send booking invitation” (“Gửi lời mời đặt lịch”). The invitation stays pending until the provider confirms.
2. **Agree on a Shoot Brief**: Client and provider align on scope, deliverables, timeline, and terms in versioned Shoot Briefs. Both sides must approve the latest brief version.
3. **Confirmation and scheduling**: Confirming a booking reserves the photographer and studio resources transactionally and provisions a private **Shoot Room**. For studio bookings, a manager assigns an active studio photographer and can reassign with a recorded reason if needed.
4. **Collaborate in the Shoot Room**: Authorized participants exchange messages, reference files, and schedule updates inside the private booking room.
5. **Proofing and photo selection**: After the shoot, the provider uploads watermarked or preview proofs (grouped by proof round). FrameRoom automatically groups visually similar photos so clients can compare shots side by side and select their favorite images.
6. **Final delivery**: The provider delivers final files or Google Drive links in the booking workspace.
7. **Completion and review**: Once a booking is completed, the client can submit a review. Booking history is retained, and only clients of completed bookings can leave reviews.

### Grouping preview photos from Google Drive

For the first preview round, upload photos directly or use Add Drive folder and Import photos for grouping. Import copies supported JPEG, PNG and WebP files from the linked folder into the same private gallery as direct uploads. Subfolders are skipped. Send previews when ready. Saving only the folder link lets clients select by filename in Drive without grouping or in-app comparison.

### Client permission for portfolio photos

At `/portfolio`, photographers can choose Request client photos, open a completed shoot and request permission for individual JPEG, PNG or WebP files delivered through FrameRoom. The client can allow or decline each request under Delivery in `/bookings`. Only approved photos can be copied to a personal draft. Publishing is a separate step. Drive links, ZIP and RAW files are ineligible.

## Portfolios, services, and studio workspace

- **Portfolio management** (`/portfolio`): Photographers upload albums, add captions and tags, set cover photos, and link example albums to services. Uploaded images are automatically optimized to WebP.
- **Service management**: Create and edit photography packages with genre, price, duration, delivery terms, and optional add-ons.
- **Studio management** (`/studio`): Create a studio (requires a photographer profile), invite team members, assign managers, manage studio availability, defaults, shared portfolios, and studio bookings.

## Privacy, reporting, and community guidelines

- **Reporting content**: Signed-in users can report a collection, photograph, or review directly from its page so the moderation team can investigate.
- **Community guidelines** (`/community`): Publish only photographs you own or have permission to share, obtain consent before publishing portraits, and keep messages respectful and focused on the shoot.
- **Privacy and browser storage** (`/privacy`): FrameRoom stores authentication state, language preference, read-message markers, and cached sample images in the browser. Private project rooms, messages, and delivery files are restricted to authorized participants.
- **Help centre** (`/support`, `/about`): Quick links for password recovery, booking status checks, and content reporting.

## Technical architecture summary

- **Web frontend**: React 19, TypeScript, Vite SPA, React Router, TanStack Query, and Astryx design components.
- **Backend API**: Node.js 22, TypeScript, Fastify, Zod validation, and Sharp for WebP image processing.
- **Database and storage**: PostgreSQL via Supabase (Auth, Storage, Realtime, Row-Level Security, and versioned SQL migrations).
- **AI services**: Server-side AI orchestration with budget tracking, background worker jobs, optional SigLIP 2 photo vector search, and a RAG-powered documentation assistant backed by Groq.
