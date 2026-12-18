import { defineConfig } from '@playwright/test';
import fixture from './playwright.refinement.config';

process.env.VITE_GOOGLE_DRIVE_API_KEY = 'test-fixture';
// Only specs that install isolated route fixtures. Never start the API or worker.
export default defineConfig({
  ...fixture,
  grep: /.*/,
  // This one case reads published portfolios from a running, seeded local API.
  grepInvert: /provider and portfolio photos fit their frames/,
  workers: 1,
  expect: { timeout: 10000 },
  testMatch: [
    '**/booking-request.spec.ts',
    '**/booking-calendar.spec.ts',
    '**/project-*.spec.ts',
    '**/messaging.spec.ts',
    '**/admin.spec.ts',
    '**/photo-proofing.spec.ts',
    '**/selection-save.spec.ts',
    '**/photo-discovery.spec.ts',
    '**/portfolio-grid.spec.ts',
    '**/portfolio-permissions.spec.ts',
    '**/header.spec.ts',
  ],
  outputDir: '.artifacts/recovery-playwright',
});
