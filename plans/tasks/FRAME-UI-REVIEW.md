# FrameRoom interface review

The local comparison opens at `.artifacts/visual/index.html`. The portable copy is `.artifacts/FrameRoom-visual.zip`. Extract the archive and open `index.html` to compare the same view in each theme and viewport. The generated PNGs are local review artifacts.

## Reproduce the current screens

Run these commands at the repository root with the web dependencies and Chrome installed. The review configuration starts a Vite server on port 5189. Run it separately from the recovery suite, which uses the same port.

```powershell
$env:FRAME_ROOM_E2E_CHANNEL = 'chrome'
$env:FRAME_VISUAL = 'after'
pnpm.cmd exec playwright test -c playwright.visual.config.ts
```

The test uses Vietnamese fixture data, bundled photography and intercepted requests. It does not start an API, submit a moderation decision or contact the hosted database. The reconnecting indicator in messaging reflects the isolated session. The original baseline came from the working tree before the corrective edits. Keep those files when refreshing the comparison.

## Review coverage

- The 1366 × 900 and 375 × 812 viewports cover both themes. Each combination includes the published post, viewer, composer, inbox, booking request, personal and studio booking details, progress, brief editor, proposed changes, history, project, selection, moderation queue, report detail and notifications.
- Two additional views per combination capture the photo menu and an active selection. The viewer checks include fit, initial fullscreen state, zoom reset, filmstrip navigation, the selected caption, the desktop panel ratio and scroll restoration.
- The portfolio response supplies the publication date, author name and genre. Tags belong to individual images. The public provider profile supplies the avatar path. If a profile image is unavailable, the existing avatar component uses initials. A missing publication date stays unspecified.
- The package shown in a sent message comes from the current service record. Only the draft shows the current price. The sent message does not contain an authoritative historical price.
- This pass leaves server routes, permission checks, storage, schemas and booking transitions unchanged.
