import { defineConfig } from '@playwright/test';
import config from './playwright.recovery.config';
export default defineConfig({
  ...config,
  testMatch: '**/visual-review.spec.ts',
  outputDir: '.artifacts/redesign-tests',
  fullyParallel: true,
  workers: 2,
  timeout: 180000,
});
