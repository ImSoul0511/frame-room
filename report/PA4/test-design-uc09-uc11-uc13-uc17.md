# FrameRoom PA4 — Functional Test Cases and Test Report

These 20 cases cover four use cases from the [FrameRoom Use-case Specification v1.3](../../rup_ucspec-v2.docx.md). PA4 requires three use cases. This test set covers all four requested use cases, with five cases each.

## Test cases

In `test-cases.xlsx`, open `Test cases` and paste each block into column A on five empty rows under its use-case heading. The blocks contain columns A–E in the workbook's order. The case IDs follow the IDs already in the workbook. After execution, fill columns F–J with `Actual Result`, `Status`, `Tester`, `Tested Date`, and `Remark`. Use `Remark` for a linked defect ID or evidence reference.

Use a test environment with synthetic accounts and data. Keep the same browser, build and dataset when comparing results. Use separate browser sessions when acting as different users. Use inboxes you control for registration and complete email verification if the environment requires it. For fault simulations, set up the test condition on a QA instance, then restore normal operation after the case. Use `Blocked` if a prerequisite is missing and the result cannot be observed.

### UC9 — Search Photographer/Studio

Search fixtures for `TC-UC9-03` through `TC-UC9-07`:

| Public provider | Type | City | Genre | Published package |
| --- | --- | --- | --- | --- |
| Lotus Portrait | Photographer | Ho Chi Minh City | Portrait | VND 2,000,000 |
| Riverside Portrait | Studio | Ho Chi Minh City | Portrait | VND 2,500,000 |
| Riverlight Wedding | Studio | Ho Chi Minh City | Wedding | VND 2,000,000 |
| Coast Portrait | Photographer | Da Nang | Portrait | VND 2,000,000 |

Give each provider a public portfolio containing its genre keyword. Give all four providers the same searchable test keyword (`PA4catalog`) in a public profile or package field. Use these names and prices or record equivalent fixtures before running the cases. For filter checks, choose a budget range that includes VND 2,000,000 and excludes VND 2,500,000.

```tsv
UC9	TC-UC9-03	Browse public search results without signing in	1. Use a signed-out browser session. 2. Open public Photographer/Studio search and search for Portrait. 3. Open a matching provider and inspect the public profile, portfolio and services.	Search and public profile access work without signing in. Matching providers display their names and portfolio previews. The selected profile shows its published services, and private bookings and conversations are absent.
UC9	TC-UC9-04	Apply location, genre and budget filters together	1. Search for PA4catalog with no filters and verify all four reference providers are visible. 2. Set Ho Chi Minh City, Portrait and a budget including VND 2,000,000 and excluding VND 2,500,000. 3. Check the four reference providers against the updated results.	Lotus Portrait appears. Riverside Portrait is excluded by budget. Coast Portrait is excluded by location. Riverlight Wedding is excluded by genre. All displayed results satisfy the active filters.
UC9	TC-UC9-05	Recover from a search with no matching providers	1. Search for Portrait with a Da Nang location filter and a budget below the price of every matching Da Nang package in the reference dataset. 2. Inspect the results. 3. Remove only the budget filter and run the search again.	The first search shows a no-results message. The updated search returns Coast Portrait and continues to respect the Da Nang filter.
UC9	TC-UC9-06	Guide the visitor when the search query is blank	1. Clear all filters and note the current results. 2. Enter only spaces and attempt to submit. 3. Enter Portrait and submit again.	The blank submission does not run a new search or replace the current results. The interface prompts for a search term or filters. The corrected query returns matching public providers.
UC9	TC-UC9-07	Keep the location filter when AI search is unavailable	1. On a QA instance, make AI search unavailable while basic search remains healthy. 2. Run an AI-assisted search for Portrait with the Ho Chi Minh City filter. 3. Inspect the message, results and active filter.	The system communicates that AI search is unavailable and displays basic-search results. The Ho Chi Minh City filter remains active. Lotus Portrait or Riverside Portrait appears, and Coast Portrait is excluded.
```

### UC11 — Log In

Prepare an active Client, an active Photographer with no manager membership, a Photographer with active manager membership in Studio A only, and an internally provisioned System Administrator. Use a fresh signed-out session for each login attempt unless the case calls for a retry.

```tsv
UC11	TC-UC11-03	Sign in as an active Client	1. Open Log In as a signed-out visitor. 2. Enter the registered email and correct password for the Client. 3. Submit, open the Client's booking list and reload it.	The Client is signed in and reaches the appropriate landing page. The booking list is accessible, and the authenticated session remains valid after a reload.
UC11	TC-UC11-04	Show a generic error and allow a corrected login	1. Submit a registered email with a wrong password. 2. In a fresh signed-out session, submit a validly formatted but unregistered email with a wrong password. 3. After each attempt, check the error and try opening the booking list. 4. Retry with the correct registered credentials.	Both invalid attempts show a visible generic error that does not reveal whether the email is registered. Neither grants access to the booking list. The corrected credentials establish a session.
UC11	TC-UC11-05	Sign in as a Photographer without manager permissions	1. Sign in as the Photographer who manages no studio. 2. Open the account's own Photographer profile or portfolio management. 3. Open a test studio and look for its member-management controls.	The Photographer is signed in and can manage their own professional profile or portfolio. Member management for the test studio is unavailable to this account.
UC11	TC-UC11-06	Scope manager permissions to the correct studio	1. Sign in as the Photographer who is an active Manager of Studio A only. 2. Open the team-management view for Studio A. 3. Open the equivalent view for Studio B, where the account has no manager membership.	Studio A team management is available. Studio B team-management actions and private team data are unavailable. The same account remains signed in throughout.
UC11	TC-UC11-07	Sign in as a provisioned System Administrator	1. Sign in with the provisioned test Administrator account. 2. Open the moderation queue. 3. In a separate session, sign in as the test Client and attempt to open the same moderation view.	The Administrator's session can access the moderation queue. The Client cannot view the queue or its private report data.
```

### UC13 — Register Account

Use publicly available registration and a fresh test email for each successful registration. For the retry case, use a QA fixture that can fail the first application-profile write after authentication-account creation and permit the retry.

```tsv
UC13	TC-UC13-03	Register a new Client account	1. Open registration while signed out. 2. Select Client and submit a unique test email and a valid password with all required fields. 3. Complete email verification if prompted, then sign in and verify the account type.	Registration succeeds with one authentication account and a matching Client profile. After any required verification, the credentials work and the profile has the selected Client role.
UC13	TC-UC13-04	Register a Photographer through public registration	1. Open registration and inspect the available role options. 2. Select Photographer and register using a fresh test email and valid details. 3. Complete verification if prompted, sign in and check the professional profile and available permissions.	Public role options are Client and Photographer. Registration creates a matching Photographer profile. The new account has no Studio Manager or System Administrator permissions from registration alone.
UC13	TC-UC13-05	Prevent a duplicate account for an existing email	1. In a signed-out session, complete the form with an already registered test email and otherwise valid details. 2. Submit and observe the response and non-sensitive form fields. 3. Sign in using the existing account's original credentials and verify its role.	The system shows a registration error, preserves non-sensitive input and creates no duplicate account or new authenticated session. The existing account keeps its original role and credentials.
UC13	TC-UC13-06	Reject invalid registration details and accept a correction	1. Enter a fresh test email, select Client and fill the other mandatory fields with valid values. 2. Use a password shorter than the stated minimum and attempt to register. 3. Correct only the password, submit again and complete any required verification.	The invalid password is identified and no usable account is created on the first attempt. With a valid password, the same email can complete registration and gets one matching Client profile.
UC13	TC-UC13-07	Recover from a one-time application profile creation failure	1. Configure the QA fixture to fail the first profile write for a fresh test account while Auth creation succeeds. 2. Register and observe the profile-creation retry. 3. Use the test environment's account records to compare the Auth user ID before and after recovery and verify the profile. 4. Sign in after registration completes.	The retry uses the original Auth user ID and creates exactly one matching application profile. Registration completes after the profile is present. No duplicate authentication account is created.
```

### UC17 — Chat with Photographer or Studio

Prepare an active Client, a publicly visible provider eligible for contact, and that provider's authorized recipient account. Use a Client–provider pair with no prior conversation or booking when the case calls for it. For attachment checks, prepare a supported JPEG under 1 MB and a test file larger than 50 MB.

```tsv
UC17	TC-UC17-05	Resume the intended provider contact after login	1. In a signed-out session, open a contactable provider's public profile and click Contact. 2. Observe the login prompt and verify that the message composer is unavailable before login. 3. Sign in as a Client. 4. Verify the resumed provider, send a unique message and check it in the provider's session.	Login is required before creating a conversation or sending a message. After login, the contact action resumes for the original provider. The authorized recipient sees the message in the correct conversation.
UC17	TC-UC17-06	Exchange pre-booking messages in one persistent conversation	1. As a Client with no prior conversation or booking for this provider, click Contact and send a unique text. 2. In another session, open the message as the authorized recipient and send a reply. 3. Click Contact again from the same public profile and reload the resulting conversation.	The original text and reply remain in order in one conversation, with the correct senders and timestamps. Repeated contact opens the same conversation. No booking or Shoot Room is created by the exchange.
UC17	TC-UC17-07	Keep conversations distinct for a Photographer and their Studio	1. Use a test Photographer who also manages a contactable Studio. 2. As the same Client, open Contact on the Photographer's profile and send a unique direct inquiry. 3. Open Contact on the Studio profile and send a different inquiry. 4. Reopen both conversations and compare their recipients and timelines.	The Client has one conversation for the individual Photographer and a separate conversation for the Studio. Each retains only its own inquiry. The two histories are not merged because the same person represents both providers.
UC17	TC-UC17-08	Send a supported reference to the authorized recipient	1. Open an existing general conversation as the Client. 2. Attach a supported JPEG under 1 MB and send it. 3. In the provider's session, open the attachment and reload the conversation. 4. Verify the conversation, sender and message timestamp.	The provider can open the file. The attachment remains visible as one message in the original conversation after reload and shows the correct sender and timestamp. The general attachment has no booking link.
UC17	TC-UC17-09	Reject an oversized attachment and preserve the message draft	1. Open an existing conversation as the Client and enter a unique text draft. 2. Select a test file larger than 50 MB and attempt to send it if the UI allows. 3. Check the warning, draft and recipient timeline. 4. Replace it with the supported JPEG under 1 MB and send.	The oversized file is rejected with visible feedback. The valid text draft is retained and nothing from the rejected attempt reaches the recipient. The corrected send creates one message containing the draft and the valid attachment.
```

## Test report

### Test summary report

In `test-report.xlsm`, fill the existing `Tester` and `Date` fields. Paste the following two-column block below them and replace the bracketed values after testing. Count the 20 case IDs in this file once each. The counts for `Pass`, `Fail`, `Blocked` and `Not Run` should add up to 20. Use the build and browser versions from the actual run.

```tsv
Project	FrameRoom — PA4
Build / commit	[commit or version tested]
Environment / application URL	[environment name and URL]
Browser / version	[browser and version]
Device / OS	[device or viewport and OS version]
Test data	[fixture names, account roles and any QA-only settings]
Use cases tested	[use case IDs and names actually exercised]
Planned cases	20
Pass	[count]
Fail	[count]
Blocked	[count]
Not Run	[count]
Defects observed	[defect IDs or None if the executed cases found no defects]
Notes	[blocked cases, reason, and any retry or retest evidence]
```

For each executed case, record the actual result in `test-cases.xlsx`. A failed attempt and a successful retry are both relevant when the case checks recovery. Record both observations before assigning the final status against the expected result.

### Bug report

Use one row per observed defect in `Bug report`. For a new defect, use the next available ID in the workbook. If a failure matches an existing defect, link that ID from the case's `Remark` and record the latest observation in the existing defect's `Comment` or retest history. Use test data and omit passwords and private information from descriptions and evidence.

Copy this row into the first empty row in columns A–I for each new defect. Replace all bracketed fields with observations from the run.

```tsv
[next available defect ID]	[short title describing the observed problem]	[Case ID and prerequisites. Steps to reproduce. Expected result. Actual result.]	[UC9, UC11, UC13 or UC17]	[severity based on observed impact]	[tester name]	[test date]	[status used by the team]	[build, environment, evidence link and retest notes]
```

Check these existing defect IDs if the same symptom recurs:

| Case ID | Existing defect to check | Symptom to confirm |
| --- | --- | --- |
| TC-UC9-04 | B026 | Search ignores the budget filter. |
| TC-UC9-06 | B028 | Blank search gives no guidance. |
| TC-UC9-07 | B027 | Basic-search fallback drops the location filter. |
| TC-UC11-04 | B031 | Incorrect credentials produce a blank state. |
| TC-UC13-05 | B035 | Duplicate-email registration returns an unclear error. |
| TC-UC13-07 | B036 | Profile recovery does not complete registration. |
| TC-UC17-06 | B043 | Repeated Contact creates a duplicate conversation. |
