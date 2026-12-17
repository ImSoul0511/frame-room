# AUTH-001 — Identify invalid usernames

Signup and onboarding share field feedback for the existing profile schema.
Keep the first invalid field focused and show the localized correction until
the input is valid. Preserve credentials and block invalid submissions.
No API, database or validation rule changes are required.

## Verification

- Web typecheck passed.
- Playwright on Chrome passed both signup cases in
  `tests/e2e/auth-validation.spec.ts` (Vietnamese at 375px and English at 1280px).
  Enter with `_test` focused the username field and displayed its error.
  Changing it to `Test_user` cleared the error. No signup request was sent.
- Authenticated onboarding was not exercised in the browser.
