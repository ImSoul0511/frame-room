# Storage configuration

Confirmed MVP source: `supabase/migrations/20261030000200_mvp_workflows.sql`, `apps/api/src/services/media.ts`, `docs/api/mvp.md` on the feature branch.

| Bucket                                                                     | Public | Limit      | MIME                                                          |
| -------------------------------------------------------------------------- | ------ | ---------- | ------------------------------------------------------------- |
| `avatars`, `profile-covers`, `portfolio-images`                            | Yes    | 2 MiB each | WebP                                                          |
| `gallery-previews`, `brief-references`, `room-files`, `conversation-files` | No     | 2 MiB each | WebP                                                          |
| `ai-artifacts`                                                             | No     | 5 MiB      | WebP                                                          |
| `deliveries`                                                               | No     | 50 MiB     | JPEG, PNG, WebP, ZIP, supported RAW originals as octet-stream |

The legacy private `search-uploads` bucket retains its 24-hour cleanup for existing files.

## Convert previously uploaded photographs

The API normalizes multipart image uploads before storing them. Signed delivery
uploads preserve supported originals under
`20261126000300_proofing_and_original_deliveries.sql`. The legacy conversion
procedure below changes original bytes. Exclude originals that must be retained.

`pnpm media:webp` inventories the configured Supabase project's FrameRoom buckets with the
server-only Storage credentials. `pnpm media:webp --apply` replaces legacy JPEG and PNG bytes
with compressed WebP in place and updates delivery names and MIME types. The stored key and
access rules stay the same, including keys ending in `.jpg` or `.png`. Existing links keep working.
The command processes one object at a time, skips normalized WebP and prints failures and the
net bytes saved. A rerun repairs delivery metadata after an interrupted conversion. Back up
originals before applying if you need archival copies of the original pixels.

The API validates uploaded bytes and normalizes images. Chat attachments in
`room-files` and `conversation-files` use a single WebP of up to 1280 px on its
longest side. The API validates the main image when it is attached to a message.
Existing paired thumbnails stay in Storage. Other preview uploads still generate
paired thumbnails. The initial SQL permits authenticated direct inserts only for
owner-prefixed public/profile/reference/search paths. Gallery, room, delivery and
generated assets are API-only writes. `private.storage_read` controls private
reads and the API signs private URLs for five minutes. Published portfolio URLs are public
even if later hidden through the API. Do not store sensitive or unlicensed content
there. Reassignment can stop new reads but cannot revoke an already issued signed
URL before expiry.

Explore cards and public photo grids can request `size=preview` from `/v1/portfolio-media`.
The API builds this WebP from the main image, limiting its longest side to 1200 px without
upscaling. The photo feed supplies the preview URL and pixel width so the browser can choose
the main image for larger displays. Detail pages use the main image. The existing 320 px
`size=thumb` variant remains available for smaller tiles and as a fallback.

The endpoint checks publication status on every request before using the in-memory cache.
Previews and thumbnails have separate cache keys. No new stored files or backfill are required.

Cloud setup must create buckets and policies before media flows, configure the server-only service role key, verify object key conventions used in `media.ts`, and test cross-account read/insert denial. Storage files themselves are not contained in a Git archive or SQL migration.
