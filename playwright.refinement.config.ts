import { defineConfig } from '@playwright/test';
import config from './playwright.config';

// Isolate the regression fixtures from developer services and scheduled API jobs.
process.env.VITE_SUPABASE_URL = 'http://fixture.localhost:54321';
process.env.VITE_SUPABASE_ANON_KEY = 'fixture-public-key';
process.env.VITE_API_URL = 'http://127.0.0.1:4000';
const baseURL = 'http://localhost:5189';
export default defineConfig({
  ...config,
  testMatch: [
    '**/booking-calendar.spec.ts',
    '**/booking-request.spec.ts',
    '**/discovery.spec.ts',
    '**/provider-card-fit.spec.ts',
    '**/cover-composition.spec.ts',
    '**/service-package-card.spec.ts',
    '**/project-workspace.spec.ts',
    '**/studio-membership.spec.ts',
    '**/studio-manager-photographer.spec.ts',
    '**/studio-settings.spec.ts',
    '**/optimistic-updates.spec.ts',
    '**/admin.spec.ts',
    '**/auth-validation.spec.ts',
    '**/studio-scope.spec.ts',
    '**/package-retirement.spec.ts',
    '**/portfolio-permissions.spec.ts',
    '**/project-settings.spec.ts',
    '**/portfolio-grid.spec.ts',
    '**/photo-discovery.spec.ts',
    '**/project-progress.spec.ts',
    '**/messaging.spec.ts',
    '**/header.spec.ts',
    '**/studio-availability.spec.ts',
    '**/theme-contrast.spec.ts',
  ],
  grep: /locked roster|package duration fixes|sending an invitation opens|hourly quotes|combined package search|photographers remain visible|mobile search keeps|pagination sentinel|Explore restores loaded pages|search, genre filters|provider-card-fit\.spec\.ts|cover-composition\.spec\.ts|service package cards|project workspace groups|studio reassignment|service inquiry fills|mobile creation keeps|floating chat|quick chat loads the whole image|composer previews an image|composer expands|pending project invitations|theme contrast|studio overview|studio photographer sees|admin|onboarding|signup identifies|team controls|leaving via|sole studio|studio dashboard|profile updates immediately|failed saves show|completed project can|studio links|retire a|permission|settings|studio switching|personal packages|individual photos|role-specific stages|availability inquiry|public navigation|studio availability|a customer carries a project/,
  workers: 2,
  outputDir: '.artifacts/refine-playwright',
  use: { ...config.use, baseURL, trace: 'off' },
  webServer: {
    command: 'pnpm --filter web dev --port 5189',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 90000,
  },
});
