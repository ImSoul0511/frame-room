# DISCOVERY-002: Bound Explore provider images

Status: Testing

## Scope and acceptance

In the photographer/studio results on `/explore`, display covers in consistent frames, allowing cropping as requested. Use a 4:3 frame capped at the smaller of 280px and 42svh. Images and provider information must share the card width and one continuous surface, without background strips beside images. Preserve readable typography, album links, project context, caption interaction, and loading/error/empty behavior. No API, data, translation, or permission changes.

## Implementation

Use scoped Explore CSS to size the cover frame and fill its nested media elements. Apply centered `object-fit: cover` to preserve image proportions while cropping to the frame. Fix the frame width at 100% so reaching its height limit cannot narrow it relative to the provider information. Empty and failed covers occupy the same frame dimensions. Retain the shared card surface, border, and outer corners, with normal text size and spacing. Other provider directories retain their existing layout. The FrameRoom screen skill applies; this is custom image layout with no new Astryx controls.

## Verification

- The regression in `tests/e2e/provider-card-fit.spec.ts` passed. It covers tall, portrait, square, and landscape covers while resizing the same page through 1280x900, 375x900, and 900x400. It checks consistent frame sizing and height limits, matching image/information widths and edges, album/project links, keyboard captions, empty/broken covers, and horizontal overflow. Inspected desktop/mobile screenshots saved to ignored `.artifacts/provider-card-fit-*`.
- Targeted ESLint, Prettier, and the production web build passed for the final CSS change. The existing large entry chunk warning remains. Earlier workspace TypeScript/build and full ESLint checks also passed. The earlier full-repository Prettier scan was blocked by an inaccessible pre-existing directory under `.artifacts/dataset-tests`.
- Earlier Vitest verification passed 320 of 321 tests; one notification pagination test timed out during concurrent checks. Its file passed all three tests when rerun separately. The final change only adds client CSS and a targeted browser regression; no business code changed.
- `pnpm docs:check` reports an existing missing link from `BOOKING-002-plan.md` to `report/BOOKING-002-plan-vi.md`. The top-level `pnpm check` command is blocked by host Node 24.11.1 versus the required Node 22. Direct checks used `npm_config_engine_strict=false` without changing repository settings; commands requiring child processes ran outside the sandbox.
- Git refs were fetched successfully. Work began on `fix/DISCOVERY-002-provider-image-fit`; the final working tree reports `dev` after the follow-up. No commit, push, or deployment was performed. Reviewer acceptance remains pending.
