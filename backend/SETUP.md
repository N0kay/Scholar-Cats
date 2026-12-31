# Local scoring revision

The review server uses sample accounts and in-memory sheets. Run the local checks from the Studio root with `node scholar-preview.cjs --check`. Start the local preview with `node scholar-preview.cjs`. Restarting the process clears sample changes.

## Spreadsheet preparation for a future approved release

Use Code.gs, Progress.gs and Recovery.gs together in the same Apps Script project. Work on a private spreadsheet copy first. Set the spreadsheet and project time zones to America/Los_Angeles. Run setupSheets to add missing columns. Keep existing headers, accounts, tokens and events. Set HOST_PASSCODE in Script Properties if the legacy instructor session flow is needed.

Set the initial commander's role to `commander` on exactly one verified Users row. The first assignment is manual to prevent a registrant from claiming control. The commander selects a cadet in the Account portal to appoint a co-commander or transfer command. A transfer immediately resets the prior commander's role to student. Commanders and co-commanders can inspect stats and host activities. Role checks run on every staff action. Only the commander can assign leadership.

## Historical results

Run reviewHistory on the copy to inspect counts. restoreHistory adds missing linked results from finalized sessions and finished daily records and fills missing topics when answers survive. It preserves existing event points and manual awards. For a missing timestamp it uses the last participant update for a session, or the attempt creation time for a daily exercise. Review ambiguous and unlinked records against the original sheet. Run reviewHistory again to confirm there are no more recoverable results. These functions are editor-only.

## Launch reset

Install Code.gs, Progress.gs, Recovery.gs and Launch.gs in the existing Apps Script project. Run setupSheets, then set LAUNCH_COMMANDER_EMAIL to the existing account's email and LAUNCH_RESET_CONFIRM to RESET SCORES AND ASSIGN COMMANDER in Script Properties. Run resetScoresForLaunch once from the editor. It creates a spreadsheet backup before clearing score events and achievements, preserves accounts and daily attempt records, assigns the commander role, and records the cutoff for history recovery. Inspect LAUNCH_RESET_STATE and the backup before retrying any interrupted run. Publish a new version of the existing web app deployment and retain its URL. This operation is never exposed through the web API.

Rank and month totals use ScoreEvents and Pacific dates. Topics use question text and a keyword classifier. Scores without a question record count toward accuracy and trends. Team averages use correct answers divided by total answers. All students in one session or daily window get the same questions. Live session scores enter the ledger when the host finalizes. Quick Hits enters the ledger on submission and updates that event when corrections are complete.

The preview uses a spreadsheet emulator. Smoke-test Apps Script reads, permissions and a concurrent class on the private copy before switching endpoints. Keep demo accounts and the preview server outside the public site.
