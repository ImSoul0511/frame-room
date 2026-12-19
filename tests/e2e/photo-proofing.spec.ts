import { expect, test } from '@playwright/test';

test('clients select previews and providers can add a Drive folder or upload the set', async ({
  page,
}) => {
  const projectUrl = process.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
  test.skip(!projectUrl, 'Requires public Auth configuration; requests use local fixtures.');
  const id = (part: number) => `10000000-0000-4000-8000-${String(part).padStart(12, '0')}`;
  const ownerId = id(1);
  const projectId = id(2);
  const bookingId = id(3);
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id: ownerId,
    email: 'client@example.test',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: { provider: 'email' },
    user_metadata: { registration_role: 'client' },
    created_at: new Date().toISOString(),
    email_confirmed_at: new Date().toISOString(),
  };
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    sub: ownerId,
    aud: 'authenticated',
    exp: now + 3600,
    iat: now,
  })}.fixture`;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(
    ({ key, session }) => {
      localStorage.setItem('frameroom.language', 'en');
      localStorage.setItem(key, JSON.stringify(session));
    },
    {
      key: `sb-${new URL(projectUrl!).hostname.split('.')[0]}-auth-token`,
      session: {
        access_token: token,
        refresh_token: 'fixture',
        token_type: 'bearer',
        expires_at: now + 3600,
        expires_in: 3600,
        user,
      },
    },
  );
  await page.route(`${projectUrl}/**`, (route) => route.fulfill({ json: user }));
  let ready = false;
  let provider = false;
  let workspaceReads = 0;
  const groupChanges: string[] = [];
  const groups = new Map<string, string | null>([
    [id(5), id(5)],
    [id(6), id(5)],
  ]);
  let rejectChange = true;
  let picked: string[] = [];

  let pickedFeedback: { imageId: string; note: string; x: number | null; y: number | null }[] = [];
  let feedbackPosts = 0;
  const driveSources: {
    id: string;
    label: string;
    round: number;
    url: string;
    selectedNames: string[];
  }[] = [];
  let selectedFolders: { sourceId: string; names: string[] }[] = [];
  let removedPhoto: string | undefined;
  const uploadedCaptions: string[] = [];
  const waitingUploads: (() => Promise<void>)[] = [];
  const projectPath = `/v1/creative-projects/${projectId}`;
  const bookingPath = `/v1/bookings/${bookingId}`;
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path === '/v1/me')
      data = { id: ownerId, displayName: 'Account', roles: [provider ? 'photographer' : 'client'] };
    if (path === projectPath)
      data = {
        id: projectId,
        ownerId,
        bookingId,
        canAccessBooking: true,
        title: 'Portrait session',
      };
    if (path === '/v1/creative-projects')
      data = [{ id: projectId, ownerId, bookingId, title: 'Portrait session', idea: 'Soft light' }];
    if (path === `${bookingPath}/grouping-status`) data = { status: ready ? 'ready' : 'running' };
    if (path === bookingPath + '/gallery-groups' && route.request().method() === 'PATCH') {
      const { action, images, round } = route.request().postDataJSON() as {
        action: string;
        images: { id: string; key: string | null }[];
        round: number;
      };
      expect(round).toBe(1);
      if (rejectChange) {
        rejectChange = false;
        return route.fulfill({ status: 503, json: {} });
      }
      groupChanges.push(action);
      data = images.map((image) => {
        expect(image.key).toBe(groups.get(image.id) ?? null);
        const key =
          action === 'group'
            ? 'manual:' + id(90)
            : action === 'separate'
              ? 'manual:solo:' + image.id
              : null;
        groups.set(image.id, key);
        return { id: image.id, similarityGroupKey: key };
      });
    }
    if (path === bookingPath + '/workspace') workspaceReads++;
    if (path === bookingPath + '/workspace')
      data = {
        booking: {
          id: bookingId,
          projectId,
          status: provider ? 'in_progress' : 'proofing',
          serviceName: 'Portrait session',
          scheduledStart: '2026-07-01T02:00:00Z',
          scheduledEnd: '2026-07-01T03:00:00Z',
          totalPrice: 1000000,
        },
        project: { title: 'Portrait session' },
        isClient: !provider,
        isProvider: provider,
        briefs: [],
        room: null,
        gallery: {
          round: 1,
          status: provider ? 'draft' : 'open_for_selection',
          groupingStatus: ready ? 'ready' : 'running',
        },
        proofing: { mode: 'select', quota: 2, revisions: 1 },
        images: [5, 6, 7]
          .filter((part) => id(part) !== removedPhoto)
          .map((part) => ({
            id: id(part),
            caption: `Frame ${part}`,
            url: `/src/assets/genres/${part === 5 ? 'portrait' : 'family'}.webp`,
            proofRound: 1,
            provenance: 'captured',
            similarityGroupKey: ready ? (groups.get(id(part)) ?? null) : null,
            thumbnailUrl: part === 5 ? '/broken-preview.webp' : undefined,
          })),
        selections: [],
        photoFeedback: pickedFeedback.map((item, index) => ({
          ...item,
          id: id(20 + index),
          round: 1,
        })),
        deliveries: [],
        driveSources,
      };
    if (path === `${bookingPath}/selections` && route.request().method() === 'POST') {
      picked = route.request().postDataJSON().imageIds;
      selectedFolders = route.request().postDataJSON().driveSelections ?? [];
      pickedFeedback = route.request().postDataJSON().feedback ?? [];
      data = { ok: true };
    }
    if (path === `${bookingPath}/photo-feedback` && route.request().method() === 'POST') {
      feedbackPosts += 1;
    }
    if (path === `${bookingPath}/gallery-drive` && route.request().method() === 'PATCH') {
      const { url, label, round, add } = route.request().postDataJSON();
      expect(add).toBe(true);
      driveSources.push({ id: id(30 + driveSources.length), label, url, round, selectedNames: [] });
      data = { url };
    }
    if (path === '/v1/uploads') {
      const storagePath = `${bookingId}/${waitingUploads.length}.webp`;
      waitingUploads.push(async () => route.fulfill({ json: { data: { storagePath } } }));
      return;
    }
    if (path === `${bookingPath}/gallery-images` && route.request().method() === 'POST') {
      uploadedCaptions.push(route.request().postDataJSON().caption);
      data = { id: id(10) };
    }
    if (
      path.startsWith(`${bookingPath}/gallery-images/`) &&
      route.request().method() === 'DELETE'
    ) {
      removedPhoto = path.split('/').at(-1);
      data = { ok: true };
    }
    return route.fulfill({ json: { data } });
  });
  await page.route('**/broken-preview.webp', (route) => route.fulfill({ status: 404 }));
  await page.goto('/projects/' + projectId + '?tab=photos');
  await expect(page.getByRole('tab', { name: 'Photos & retouching' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByText('Grouping similar photos…')).toBeVisible();
  await expect(page.locator('.photographer-account-sidebar a[href="/projects"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Select photo: Photo 3' })).toBeVisible();
  await page.getByRole('button', { name: 'Select photo: Photo 1' }).click();
  ready = true;
  const group = page
    .getByRole('figure')
    .filter({ has: page.getByRole('button', { name: /full screen · Photo 1/ }) });
  const compare = group.getByRole('button', { name: 'Compare photos' });
  await expect(group).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(group.getByRole('button', { name: 'Remove selection: Photo 1' })).toBeVisible();
  const individual = page
    .getByRole('figure')
    .filter({ has: page.getByRole('button', { name: /full screen · Photo 3/ }) });
  await expect(individual).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect
    .poll(() =>
      page
        .locator('.proofing-gallery-select > figure')
        .evaluateAll(
          (figures) =>
            new Set(figures.map((figure) => Math.round(figure.getBoundingClientRect().top))).size,
        ),
    )
    .toBe(1);
  await expect(page.getByRole('button', { name: 'Edit photo groups' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Submit photos and feedback' })).toHaveCount(0);
  await expect(group.getByRole('img')).toHaveAttribute('src', /portrait.webp/);
  await compare.click();
  const dialog = page.getByRole('dialog', { name: 'Compare photos' });
  await expect(dialog.getByRole('button', { name: 'Remove selection' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(dialog.getByRole('img')).toHaveCount(2);
  await page.setViewportSize({ width: 375, height: 850 });
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(dialog.getByRole('button', { name: 'Photo A' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(dialog.getByRole('button', { name: 'Remove selection' })).toBeInViewport({
    ratio: 1,
  });
  await dialog.getByRole('button', { name: 'Photo B' }).click();
  await expect(dialog.getByRole('button', { name: 'Photo B' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(dialog.getByRole('button', { name: 'Select photo' })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 375, height: 850 });
  await dialog.getByRole('button', { name: 'Select photo' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByText(/2\/2/)).toBeVisible();
  await page.getByLabel(/Show one photo per group/).check();
  await expect(page.getByText('2 selected in group')).toBeVisible();
  await group.locator('.photo-expand').click();
  const viewer = page.locator('.photo-viewer');
  await expect(viewer).toContainText('Group 1');
  await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('img')).toHaveAttribute('alt', 'Photo 2');
  await page.keyboard.press('ArrowRight');
  await expect(viewer.locator('img')).toHaveAttribute('alt', 'Photo 1');
  await viewer.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Group 1 · 2' }).click();
  await expect(page.locator('.proofing-gallery-grid figure')).toHaveCount(2);
  await expect(individual).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue to mark photos' }).click();
  await expect(page.getByRole('button', { name: /^(Select photo|Remove selection):/ })).toHaveCount(
    0,
  );
  await expect(page.locator('.proofing-photo-nav button[aria-label="Photo 3"]')).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 900 });
  const frame5 = page.locator('.proofing-gallery-review figure').filter({ hasText: 'Photo 1' });
  await expect
    .poll(() => frame5.evaluate((figure) => figure.getBoundingClientRect().width))
    .toBeGreaterThan(700);
  await expect
    .poll(() =>
      frame5.evaluate((figure) => {
        const photo = figure.querySelector('.proofing-frame')!.getBoundingClientRect();
        const notes = figure.querySelector('.proofing-note-panel')!.getBoundingClientRect();
        return notes.left > photo.right;
      }),
    )
    .toBe(true);
  for (const photo of await page
    .locator('.proofing-gallery-review .proofing-frame img[alt="Photo"]')
    .all()) {
    await photo.scrollIntoViewIfNeeded();
    await expect(photo).toHaveCSS('object-fit', 'contain');
    await expect(photo).not.toHaveCSS('border-radius', '0px');
    await expect
      .poll(() =>
        photo.evaluate((image: HTMLImageElement) => {
          const { width, height } = image.getBoundingClientRect();
          return Math.abs(width / height - image.naturalWidth / image.naturalHeight);
        }),
      )
      .toBeLessThan(0.01);
  }
  await frame5
    .getByRole('button', { name: 'Annotate photo' })
    .click({ position: { x: 60, y: 60 } });
  await frame5.getByRole('textbox', { name: 'Marked point #1' }).fill('Brighten the face');
  await frame5
    .getByRole('button', { name: 'Annotate photo' })
    .click({ position: { x: 90, y: 90 } });
  await frame5
    .getByRole('textbox', { name: 'Marked point #2' })
    .fill('Reduce the background glare');
  await page.reload();
  await frame5.locator('.proofing-marker-list button').nth(1).click();
  await expect(frame5.getByRole('textbox', { name: 'Marked point #2' })).toHaveValue(
    'Reduce the background glare',
  );
  await expect(page.getByRole('button', { name: 'Submit photos and feedback' })).toBeEnabled();
  const photoNav = page.getByRole('navigation', { name: 'Mark selected photos' });
  await photoNav.getByRole('button', { name: 'Photo 2' }).click();
  await expect(
    page.locator('.proofing-photo-caption strong').filter({ hasText: 'Photo 2' }),
  ).toBeVisible();
  await photoNav.getByRole('button', { name: 'Photo 1' }).click();
  await photoNav.getByRole('button', { name: 'Next photo' }).click();
  await expect(
    page.locator('.proofing-photo-caption strong').filter({ hasText: 'Photo 2' }),
  ).toBeVisible();
  await expect(
    page.locator('.proofing-photo-caption strong').filter({ hasText: 'Photo 1' }),
  ).toHaveCount(0);
  await photoNav.getByRole('button', { name: 'Previous photo' }).click();
  await frame5.locator('.proofing-marker-list button').first().click();
  await expect(frame5.getByRole('textbox', { name: 'Marked point #1' })).toHaveValue(
    'Brighten the face',
  );
  await expect(page.getByRole('button', { name: 'Submit photos and feedback' })).toBeEnabled();
  expect(feedbackPosts).toBe(0);
  await page.getByRole('button', { name: 'Submit photos and feedback' }).click();
  await expect.poll(() => [...picked].sort()).toEqual([id(5), id(6)]);
  expect(pickedFeedback.map((item) => item.note)).toEqual([
    'Brighten the face',
    'Reduce the background glare',
  ]);
  expect(feedbackPosts).toBe(0);

  provider = true;
  await page.setViewportSize({ width: 375, height: 850 });
  await page.reload();
  await expect(
    page.getByRole('figure').filter({ hasText: 'Photo 1' }).locator('.proofing-pin'),
  ).toHaveCount(2);
  await expect(page.getByRole('button', { name: /^(Select photo|Remove selection):/ })).toHaveCount(
    0,
  );
  const mobilePhotos = page.locator('.proofing-filmstrip img');
  await expect(mobilePhotos).toHaveCount(3);
  for (const photo of await mobilePhotos.all()) await photo.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      mobilePhotos.evaluateAll(
        (images) =>
          new Set(images.map((image) => Math.round(image.getBoundingClientRect().top))).size,
      ),
    )
    .toBe(1);
  await expect(page.getByRole('button', { name: /^(Suggest photos|Edit) with AI$/ })).toHaveCount(
    0,
  );
  const edit = page.getByRole('button', { name: 'Edit photo groups' });
  const editor = page.getByRole('dialog', { name: 'Edit photo groups' });
  await edit.click();
  const frame = (part: number) =>
    editor.getByRole('button', { name: new RegExp('Photo ' + (part - 4)) });
  const merge = editor.getByRole('button', { name: 'Group together' });
  await frame(5).click();
  await expect(merge).toBeDisabled();
  await frame(7).click();
  await expect(merge).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() => editor.evaluate((node) => node.scrollWidth <= node.clientWidth))
    .toBe(true);
  await editor.screenshot({ path: '.artifacts/group-editor-mobile.png' });
  await merge.click();
  await expect(editor.getByRole('alert')).toBeVisible();
  await expect(frame(5)).toHaveAttribute('aria-pressed', 'true');
  await merge.click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByText('Photo groups saved')).toBeVisible();
  await page.reload();
  await edit.click();
  await expect(frame(7)).toContainText('Group 1');
  await expect(frame(6)).toContainText('Single');
  await frame(7).click();
  await editor.getByRole('button', { name: 'Keep separate' }).click();
  await expect(editor).toHaveCount(0);
  await edit.click();
  await expect(frame(7)).toContainText('Single');
  await frame(7).click();
  await editor.getByRole('button', { name: 'Use automatic grouping' }).click();
  await expect(editor).toHaveCount(0);
  await expect(edit).toBeVisible({ timeout: 10000 });
  expect(groupChanges).toEqual(['group', 'separate', 'automatic']);
  const fixture = (name: string) => ({
    name,
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  const picker = page.getByLabel('Upload photo set', { exact: true });
  const beforeBatch = workspaceReads;
  await picker.setInputFiles([fixture('one.png'), fixture('two.png')]);
  await expect(page.getByText('Uploading photo set 0/2')).toBeVisible();
  await expect.poll(() => waitingUploads.length).toBe(1);
  await waitingUploads[0]();
  await expect.poll(() => waitingUploads.length).toBe(2);
  await waitingUploads[1]();
  await expect.poll(() => uploadedCaptions).toEqual(['one.png', 'two.png']);
  await expect.poll(() => workspaceReads - beforeBatch).toBe(1);
  await picker.setInputFiles([fixture('cancel.png'), fixture('keep.png'), fixture('queued.png')]);
  await expect.poll(() => waitingUploads.length).toBe(3);
  const queue = page.locator('.preview-queue');
  await queue.screenshot({ path: '.artifacts/recovery-preview-queue.png' });
  const cancel = (name: string) =>
    queue
      .locator('li')
      .filter({ hasText: name })
      .getByRole('button', { name: 'Cancel', exact: true })
      .click();
  await cancel('queued.png');
  await cancel('cancel.png');
  await expect.poll(() => waitingUploads.length).toBe(4);
  await waitingUploads[2]();
  await waitingUploads[3]();
  await expect(queue).toHaveCount(0);
  await expect(page.getByText('Cancelled · 2')).toBeVisible();
  expect(uploadedCaptions).toEqual(['one.png', 'two.png', 'keep.png']);
  expect(waitingUploads).toHaveLength(4);
  await expect(page.getByRole('button', { name: 'Confirm photo', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Add Drive folder', exact: true }).click();
  const driveDialog = page.getByRole('dialog', { name: 'Add Drive folder' });
  const folder = 'https://drive.google.com/drive/folders/preview-photos';
  await driveDialog.getByLabel('Google Drive folder link').fill(folder);
  await driveDialog.getByLabel('Folder name').fill('Camera A');
  await driveDialog.getByRole('button', { name: 'Save link only', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Open Drive folder · Camera A' })).toHaveAttribute(
    'href',
    folder,
  );

  await page.getByRole('button', { name: 'Add Drive folder', exact: true }).click();
  await driveDialog.getByLabel('Google Drive folder link').fill(folder + '?usp=sharing');
  await expect(driveDialog.getByText('This folder is already in this round.')).toBeVisible();
  await expect(driveDialog.getByRole('button', { name: 'Save link only' })).toBeDisabled();
  await driveDialog.getByLabel('Google Drive folder link').fill(folder + '-second');
  await driveDialog.getByLabel('Folder name').fill('Camera B');
  await driveDialog.getByRole('button', { name: 'Save link only', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Open Drive folder · Camera B' })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/bookings/${bookingId}`);
  await page.getByRole('tab', { name: 'Preview photos' }).click();
  const previewTab = page.getByRole('tabpanel', { name: 'Preview photos' });
  const send = previewTab.getByRole('button', { name: 'Send previews', exact: true });
  await expect(send).toBeEnabled();
  const bookingPhotos = previewTab.locator('.proofing-filmstrip img');
  await expect(bookingPhotos).toHaveCount(3);
  for (const photo of await bookingPhotos.all()) await photo.scrollIntoViewIfNeeded();
  await expect
    .poll(async () => {
      const imageBottom = await bookingPhotos.evaluateAll((images) =>
        Math.max(...images.map((image) => image.getBoundingClientRect().bottom)),
      );
      return (await send.evaluate((button) => button.getBoundingClientRect().top)) - imageBottom;
    })
    .toBeGreaterThanOrEqual(16);
  await previewTab.locator('.proofing-filmstrip').getByRole('button', { name: 'Photo 3' }).click();
  const remove = previewTab.getByRole('button', { name: 'Delete photo: Photo 3' });
  await expect(remove.locator('svg')).toHaveCSS('stroke', 'rgb(255, 255, 255)');
  await expect(remove).toHaveText('');
  page.once('dialog', (dialog) => void dialog.accept());
  await remove.click();
  await expect.poll(() => removedPhoto).toBe(id(7));
  await expect(previewTab.getByRole('button', { name: 'Photo 3', exact: true })).toHaveCount(0);

  provider = false;
  await page.goto(`/projects/${projectId}?tab=photos`);
  await page.getByLabel('Selected Drive photo names · Camera A').fill('one.png');
  await page.getByLabel('Selected Drive photo names · Camera B').fill('one.png');
  await expect(page.getByRole('button', { name: 'Review selection' })).toHaveCount(0);
  await page.getByLabel('I checked the matching names', { exact: false }).check();
  await expect(page.getByRole('alert').filter({ hasText: 'share a filename' })).toBeVisible();
  await page.getByRole('button', { name: 'Review selection' }).click();
  await expect(page.locator('.proofing-stage-heading')).toContainText('Camera A');
  await expect(page.locator('.proofing-stage-heading')).toContainText('Camera B');
  await page.getByRole('button', { name: 'Submit photos and feedback' }).click();
  await expect
    .poll(() => selectedFolders)
    .toEqual([
      { sourceId: id(30), names: ['one.png'] },
      { sourceId: id(31), names: ['one.png'] },
    ]);
  expect(picked).toEqual([]);
  await page.goto('/projects');
  const projectCard = page.getByRole('link', { name: /Portrait session/ });
  await expect(projectCard.getByText('Soft light', { exact: true })).toBeVisible();
  await expect(projectCard.getByText('Shoot booking', { exact: true })).toHaveCount(0);
});
