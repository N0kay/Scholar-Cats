# Scholar Cats V6 Backend Setup (Google Apps Script + Sheets)

`Code.gs` is a drop-in Google Apps Script backend for the **V6 Scholar Cats** site. It preserves all existing endpoints for **Highlighters**, **Test**, and **Daily Quick Hits**, and adds:

- **Accounts**: `register`, `login`, `logout`, `me`, `updateProfile`, `listUsers`
- **Monthly Leaderboard**: `leaderboard` (auto-resets each `YYYY-MM`, past months viewable)
- **Scoring Sheet**: automatic calculation for **Highlighters**, **Test**, and **Quick Hits** (including removing the `-1` penalty once all Quick Hits corrections are saved!)
- **Weekly `#1` Streaks** & **Cosmetic Achievements** (including **Joel Torres Award** for scoring `5/50` or lower on a Test)
- **Host Awards**: `finalizeSession` (awards session points + Top 3 bonuses once) and `awardManual`

## Setup Steps

1. Open the Google Sheet bound to your Scholar Cats Web App.
2. Go to **Extensions → Apps Script**.
3. Replace `Code.gs` with [Code.gs](./Code.gs).
4. In **Project Settings → Script Properties**, add:
   - Key: `HOST_PASSCODE`
   - Value: `<your secret host passcode>`
5. Select `setupSheets` in the dropdown and click **Run** (approve permissions).
   - Creates `Users`, `Tokens`, `ScoreEvents`, `Achievements`, `Sessions`, `Participants`, and `DailyAttempts`.
6. Optional: add a `DailyBank` tab with columns `question | answer | category | opt1 | opt2 | opt3` to customize the Daily Quick Hits question pool.
7. Click **Deploy → Manage deployments → Edit → Version: New version → Deploy** (Execute as: **Me**, Access: **Anyone**).
8. Keep `API_URL` in [config.js](../config.js) pointing to that deployment.

## Security Notes

- Passwords are stored with a per-user random salt and iterated SHA-256 hash — never plaintext.
- Sessions use opaque random tokens stored hashed in `Tokens` with a 30-day expiration.
- Uploaded profile pictures are resized client-side to `128×128` JPEG so they fit cleanly in a single Google Sheets cell.
