import { test, expect } from '@playwright/test';

test('botanical flowers stay joined to their stems while swaying', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/home', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.hero-flower-left .botanical-main-head')).toBeVisible();
  expect(
    await page.locator('.hero-flower-left .botanical-main-head .botanical-petal').count(),
  ).toBeGreaterThan(3);
  const positions = [];
  for (const time of [0, 1000, 2100, 3100]) {
    const geometry = await page.locator('.hero-flower-left').evaluate((node, currentTime) => {
      node.querySelectorAll('*').forEach((element) =>
        element.getAnimations().forEach((animation) => {
          animation.pause();
          animation.currentTime = currentTime;
        }),
      );
      const stalk = node.querySelector<SVGPathElement>('.botanical-tip > .botanical-stalk')!;
      const end = stalk
        .getPointAtLength(stalk.getTotalLength())
        .matrixTransform(stalk.getScreenCTM()!);
      const origins = [
        ...node.querySelectorAll<SVGGElement>('.botanical-main-head .botanical-petal'),
      ].map((petal) => new DOMPoint(0, 0).matrixTransform(petal.getScreenCTM()!));
      return {
        x: end.x,
        y: end.y,
        gaps: origins.map((point) => Math.hypot(point.x - end.x, point.y - end.y)),
      };
    }, time);
    expect(Math.max(...geometry.gaps)).toBeLessThan(0.1);
    positions.push(geometry);
  }
  expect(
    Math.max(
      ...positions.map((position) =>
        Math.hypot(position.x - positions[0].x, position.y - positions[0].y),
      ),
    ),
  ).toBeGreaterThan(8);
  await expect(page.locator('.hero-flower-left .botanical-sprig')).toHaveCount(3);
  await expect(page.locator('.watercolor-wash-left')).toHaveCount(1);
  await page
    .locator('.hero-flower-left .botanical-main-head')
    .screenshot({ path: '.artifacts/botanical-detail.png' });
  await page.screenshot({ path: '.artifacts/botanical-desktop.png' });
  await page.setViewportSize({ width: 375, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.screenshot({ path: '.artifacts/botanical-mobile.png' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(
    await page
      .locator('.hero-flower-left .botanical-stem')
      .evaluate((node) => getComputedStyle(node).animationName),
  ).toBe('none');
});

for (const [width, height] of [
  [320, 640],
  [375, 812],
]) {
  test('Vietnamese home opens the photo feed directly at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => localStorage.setItem('frameroom.language', 'vi'));
    await page.route('**/v1/**', (route) => route.fulfill({ json: { data: [] } }));
    await page.goto('/home?project=demo');
    const browse = page.getByRole('link', { name: 'Khám phá những khung hình' });
    await expect(browse).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.screenshot({ path: '.artifacts/home-direct-' + width + '.png' });
    await expect(browse).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.aperture-dots button')).toHaveCount(12);
    expect(
      await page
        .locator('.aperture-dots button')
        .evaluateAll((buttons) =>
          buttons.every((button) => button.clientWidth >= 24 && button.clientHeight >= 40),
        ),
    ).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await browse.click();
    await expect(page).toHaveURL('/inspiration?project=demo');
  });
}

for (const width of [1280, 375]) {
  test(`Home uses fixed local samples at ${width}px`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height: 900 });
    const lookups: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/v1/portfolios')) lookups.push(request.url());
    });
    await page.goto('/home#genres');
    const photo = page.locator('.moodboard-photo img').first();
    await photo.scrollIntoViewIfNeeded();
    await expect
      .poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    const samples = () =>
      page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .filter(
            (entry) =>
              (entry as PerformanceResourceTiming).initiatorType === 'img' &&
              entry.name.includes('.webp'),
          )
          .map((entry) => new URL(entry.name).pathname),
      );
    const first = await samples();
    expect(first.length).toBeGreaterThan(0);
    await page.reload();
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => samples()).toContain(first[0]);
    const transfer = await page.evaluate(
      (path) =>
        performance
          .getEntriesByType('resource')
          .filter(
            (entry) =>
              new URL(entry.name).pathname === path &&
              (entry as PerformanceResourceTiming).initiatorType === 'img',
          )
          .map((entry) => (entry as PerformanceResourceTiming).transferSize),
      first[0],
    );
    // Chromium records zero for a memory hit and 300 for a header-only revalidation in Vite.
    expect(transfer.some((bytes) => bytes === 0 || bytes === 300)).toBe(true);
    expect(lookups).toEqual([]);
    await expect(page.locator('.glimpse-thumbnail').first()).toHaveCSS('border-top-width', '5px');
    await expect(page.locator('.glimpse-thumbnail').first()).toHaveCSS(
      'border-top-left-radius',
      '0px',
    );
    await expect(page.locator('.moodboard-photo').first()).toHaveCSS('border-top-width', '7px');
    await expect(page.locator('.moodboard-photo').first()).toHaveCSS(
      'border-top-left-radius',
      '0px',
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}

test('the Home lens switches to darker watercolor washes with the theme', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/home');
  const rotor = page.locator('.aperture-rotor');
  const stops = rotor.locator('linearGradient stop');
  const brightness = () =>
    stops.evaluateAll((elements) =>
      elements.map((stop) => {
        const [r, g, b] = getComputedStyle(stop)
          .stopColor.match(/[\d.]+/g)!
          .map(Number);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }),
    );
  await expect(rotor).toBeVisible();
  const light = await brightness();
  expect(light.length).toBeGreaterThan(0);
  const toggle = page.locator('.theme-switcher:visible').first();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const dark = await brightness();
  expect(dark.every((value, index) => value < light[index] * 0.65)).toBe(true);
  await toggle.click();
  expect(await brightness()).toEqual(light);
});

test('the Home lens keeps turning slowly while the page scrolls in either direction', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/home#genres');
  const rotor = page.locator('.aperture-rotor');
  await expect(rotor).toHaveAttribute('style', /rotate\(-/);

  const { advances, scrollPositions } = await rotor.evaluate(async (node) => {
    const start = window.scrollY;
    const angle = () => -parseFloat((node as HTMLElement).style.transform.slice('rotate('.length));
    const advances = [];
    const scrollPositions = new Set<number>();
    let previous = angle();
    for (let frame = 0; frame < 12; frame++) {
      window.scrollTo({ top: start + (frame % 2 === 0 ? 120 : 0), behavior: 'instant' });
      await new Promise(requestAnimationFrame);
      scrollPositions.add(window.scrollY);
      const current = angle();
      advances.push(current - previous);
      previous = current;
    }
    return { advances, scrollPositions: scrollPositions.size };
  });
  expect(scrollPositions).toBeGreaterThan(1);
  expect(advances.every((advance) => advance >= 0 && advance < 0.35)).toBe(true);
  expect(advances.reduce((total, advance) => total + advance, 0)).toBeGreaterThan(0.05);
});

test('dragging the lens follows the pointer and selects the adjacent genre', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/home#genres');
  const dial = page.getByRole('slider');
  const rotor = page.locator('.aperture-rotor');
  const rect = (await dial.boundingBox())!;
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const radius = rect.width * 0.35;
  await page.mouse.move(cx + radius, cy);
  await page.mouse.down();
  await page.mouse.move(cx + radius * Math.cos(Math.PI / 6), cy + radius * Math.sin(Math.PI / 6), {
    steps: 8,
  });
  await expect
    .poll(() => rotor.evaluate((el) => parseFloat(el.style.transform.slice(7))))
    .toBeGreaterThan(0);
  await page.mouse.up();
  await expect(dial).toHaveAttribute('aria-valuenow', '12');
  await expect(rotor).toHaveAttribute('style', /rotate\(30deg\)/);
});

test('the lens continues through open and closed positions during repeated spins', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/home#genres');
  const dial = page.getByRole('slider');
  const rotor = page.locator('.aperture-rotor');
  const blade = rotor.locator('defs path').first();
  const rect = (await dial.boundingBox())!;
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const radius = rect.width * 0.35;
  const move = async (degrees: number) =>
    page.mouse.move(
      cx + radius * Math.cos((degrees * Math.PI) / 180),
      cy + radius * Math.sin((degrees * Math.PI) / 180),
    );
  const angle = () => rotor.evaluate((el) => parseFloat(el.style.transform.slice(7)) || 0);
  await move(0);
  await page.mouse.down();
  const pivots: string[] = [];
  for (const degrees of [15, 30, 45, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360]) {
    await move(degrees);
    await expect.poll(angle).toBeCloseTo(degrees, 0);
    if (degrees <= 60) pivots.push((await blade.getAttribute('transform'))!);
  }
  expect(new Set(pivots).size).toBeGreaterThan(2);
  await page.mouse.up();
  await expect.poll(angle).toBeCloseTo(360, 0);
  await move(0);
  await page.mouse.down();
  for (const degrees of [-15, -30, -45, -60, -90]) {
    await move(degrees);
    await expect.poll(angle).toBeCloseTo(360 + degrees, 0);
  }
  await page.mouse.up();
  await expect.poll(angle).toBeCloseTo(270, 0);
  await expect(dial).toHaveAttribute('aria-valuenow', '4');
});

test('tapping a genre on the lens turns it to that genre', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => localStorage.setItem('frameroom.language', 'en'));
  await page.goto('/home#genres');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const controls = page.locator('.aperture-dots button');
  await controls.nth(2).click();
  await expect(controls.nth(2)).toHaveAttribute('aria-pressed', 'true');
  const rotor = page.locator('.aperture-rotor');
  await rotor.locator('text[data-genre-index="3"]').click();
  await expect(controls.nth(3)).toHaveAttribute('aria-pressed', 'true');
  await expect(rotor).toHaveAttribute('style', /rotate\(-90deg\)/);
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuetext', 'Family');
});

test('each genre has two distinct, decodable samples and About has both prints', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.addInitScript(() => localStorage.setItem('frameroom.language', 'vi'));
  await page.goto('/home#genres');
  const controls = page.locator('.aperture-dots button');
  await expect(controls).toHaveCount(12);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const stories = page.locator('.aperture-stories');
  const storyHeight = await stories.evaluate((node) => node.getBoundingClientRect().height);
  for (const control of await controls.all()) {
    await control.click();
    await expect(control).toHaveAttribute('aria-pressed', 'true');
    expect(await stories.evaluate((node) => node.getBoundingClientRect().height)).toBe(storyHeight);
    const images = page.locator('.moodboard-photo img');
    await expect(images).toHaveCount(2);
    for (const image of await images.all()) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    }
    const sources = await images.evaluateAll((imgs) => imgs.map((img) => img.currentSrc));
    expect(new Set(sources).size).toBe(2);
  }
  await page.goto('/about');
  const prints = page.locator('.about-photographs img');
  await expect(prints).toHaveCount(2);
  for (const print of await prints.all()) {
    await expect.poll(() => print.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  }
});
