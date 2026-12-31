# Secure deployment

The updated website requires the updated Apps Script backend. The old web app
does not support email-code sign-in. Test on a private copy before changing the
production deployment.

## Install

1. Make a private copy of the spreadsheet and Apps Script project. Keep the
   original and its backups intact. Set both time zones to America/Los_Angeles.
2. Add Code.gs, Progress.gs, Recovery.gs, Launch.gs, Security.gs and Scoring.gs
   from this directory. Add SecureBank.gs from the private local
   `C:\\njrotc-reels\\private-backend\\SecureBank.gs` file to the Apps Script project.
   Keep that file and spreadsheet private. The bank supplied here was previously
   public in Git history. Replace both its question banks with fresh private
   questions before using it for high-stakes assessment. The main bank format is a list of
   `[question, correctAnswer, category, [wrong1, wrong2, wrong3]]` rows.
3. Run setupSheets from the editor. Authorize the Sheets and email permissions
   when prompted. Email sign-in uses MailApp and is subject to Google quotas.
   The application caps sends at 40 per hour, 80 per UTC day and 3 per address
   per hour. Adjust limits only after considering abuse and your quota.
4. Deploy the copy as a web app and point a private website checkout at its URL
   in config.js. Never commit a private test endpoint. Existing passwords and
   legacy tokens no longer grant access. Cadets sign in with a single-use code
   sent to their account email. New accounts require a name.
5. Test with separate student, commander and co-commander accounts. Verify
   expired or reused codes, invalid answers, expired sessions, duplicate
   submissions, unauthorized role changes, deletion, public profiles and
   command reports. Test both activity modes and Quick Hits.
6. Verify the intended commander's mailbox by signing in on the copy. For
   production, the account must sign in with a code before assignment. Set the
   role on that verified Users row in the private sheet. Only one row should
   have the commander role.

## Optional launch reset

Run only when the owner intends to clear score history. After setupSheets and
the commander's verified sign-in, set Script Properties LAUNCH_COMMANDER_EMAIL
to the verified account email and LAUNCH_RESET_CONFIRM to
`RESET SCORES AND ASSIGN COMMANDER`. Run resetScoresForLaunch once from the
editor. It copies the spreadsheet before clearing ScoreEvents and Achievements,
preserves accounts and daily attempts, assigns command and sets a recovery
cutoff. Check LAUNCH_RESET_STATE and LAUNCH_BACKUP_ID before handling any
interrupted run. The backup contains private account information.

## Production rollout

Install and authorize the tested files in the production project, run
setupSheets, then deploy a new version of the existing web app deployment
without changing its URL. Retire any other active legacy deployments that
still expose password or passcode actions. Verify the production endpoint and
email delivery before merging the matching website into main. Coordinate the
backend and website change in a maintenance window. If verification fails,
disable the affected deployment until repaired.

The browser keeps its token in sessionStorage, with an eight-hour server
expiry. Sensitive actions require a sign-in within ten minutes. Apps Script
cannot provide an HttpOnly cookie through this GitHub Pages architecture.
For stronger isolation and abuse protection, migrate authentication and the API
to a managed backend with secure cookies and centralized rate limiting.

## Local tests

Set SECURE_BANK_FILE to the absolute path of the private SecureBank.gs file,
then run `node --test backend/tests/security.test.cjs` from the repository.
The tests simulate Apps Script services and send no email.
