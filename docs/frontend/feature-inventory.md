# Web routes and user journeys

[App.tsx](../../apps/web/src/App.tsx) defines these routes. The web app supports English and Vietnamese.

| Page                   | URL                                                         | Main interaction                                                                                           |
| ---------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Home                   | `/home` and `/`                                             | Browse fixed genre samples and open a genre.                                                               |
| Explore                | `/explore`                                                  | Search by name and filter by location, genre or style. `/search` forwards its query here.                  |
| Directory and genres   | `/photographers`, `/studios`, `/genres/:genre`              | Browse providers and published work.                                                                       |
| Albums and providers   | `/portfolios/:id`, `/providers/:type/:id`                   | View image captions, tags, album and creator details. Contact a provider or choose a service.              |
| Service details        | `/services/:id`                                             | Review service terms, browse linked example albums and see optional add-ons before booking.                |
| Registration           | `/auth`, `/auth/callback`, `/reset-password`, `/onboarding` | Sign up, verify email, complete a profile or recover access. New public accounts start as clients.         |
| Account                | `/profile`, `/settings`, `/notifications`                   | Manage identity, avatar and notifications.                                                                 |
| Professional workspace | `/portfolio`, `/studio`                                     | Manage collections, services and studio membership according to role.                                      |
| Selected studio        | `/studio/:studioId`, `?tab=settings`, `?tab=team`           | Switch studios explicitly. Manage scoped work and membership. Open public previews separately.             |
| Projects and bookings  | `/projects`, `/projects/:id`, `/bookings`, `/bookings/:id`  | Prepare a brief, book a provider, collaborate, select proofs and receive delivery.                         |
| Messaging              | Floating chat and `/messages`                               | Open Personal conversations, project rooms or studio groups. Expand a compact conversation with its draft. |
| Information            | `/about`, `/support`, `/community`, `/privacy`              | Read about FrameRoom, booking help, publishing guidelines and browser storage.                             |
| Operations             | `/admin`, `/admin/booking-completions`, `/admin/accounts`   | Dedicated portal for moderation and booking resolution. System admins manage access.                       |
| Health                 | `/health`                                                   | Check API liveness.                                                                                        |

The Admin Portal has its own sidebar and account toolbar. The moderation queue shows report type, submission time and current status. Inspect a report or review to see its details and decision history. Booking completion and access control use the same console layout, with actions limited to the administrator's existing access level.

In direct messages, the composer’s **+** button lets providers share available packages in chat or open a private quote form. Customers use it to book a package or review received quotes and open a booking form in a dialog.

The Work groups tab includes studio groups, existing booking rooms and links to accessible project workspaces that have no room.
