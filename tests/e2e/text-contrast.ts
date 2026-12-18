import { expect, type Locator } from '@playwright/test';

export async function expectReadableText(locator: Locator, pseudo?: '::placeholder') {
  await expect(locator).toBeVisible();
  const contrast = await locator.evaluate((element, pseudo) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d')!;
    const backgrounds: string[] = [];
    for (let surface: Element | null = element; surface; surface = surface.parentElement) {
      backgrounds.unshift(getComputedStyle(surface).backgroundColor);
    }
    const paint = (color: string) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
    };
    const luminance = () => {
      const [red, green, blue] = Array.from(context.getImageData(0, 0, 1, 1).data, (byte) => {
        const value = byte / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    paint('white');
    backgrounds.forEach(paint);
    const background = luminance();
    context.globalAlpha = pseudo ? Number(getComputedStyle(element, pseudo).opacity) : 1;
    for (let parent: Element | null = element; parent; parent = parent.parentElement) {
      context.globalAlpha *= Number(getComputedStyle(parent).opacity);
    }
    paint(getComputedStyle(element, pseudo).color);
    const text = luminance();
    return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
  }, pseudo);
  expect(contrast, `Text contrast for ${locator}`).toBeGreaterThanOrEqual(4.5);
}
