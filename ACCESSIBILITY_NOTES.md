# Accessibility & Compliance Notes

## December 30, 2026 — Button Contrast Adjustment (WCAG 2.1 AA)

- **Issue:** On the dark theme, `--accent-ink` (`#fff8ed`) on `--accent` (`#ec334c`) had a contrast ratio of **3.87:1**, which passes large text (`3:1`) but falls below WCAG 2.1 AA for normal text (`4.5:1`).
- **Change:** Kept `--accent` (`#ec334c`) unchanged for decorative borders, active underlines, bars, and display accents (it already has **4.80:1** contrast against dark background `#0d0b0f`). Switched button and skip-link backgrounds behind normal light text to the existing `--action` token (`#bb1d3b` in dark theme, `#aa1433` in light theme), which achieves **5.94:1** contrast with `#fff8ed` and **6.26:1** with `#fff`.
- **Files updated:** `account.css` (`.sc-btn`, `.sc-btn.active`), `legal.css` (`.skip-link`), `highlighters.html` (`button`), and `test.html` (`button`).
- **To adjust later:** Update `--action` in `shell.css` and the inline `button` rule in `highlighters.html` / `test.html`.

## Media Release & Commander Contact

- **Site owner fallback:** `Sabino Meza` (default when offline or before backend redeploy).
- **Dynamic commander contact:** `legal-contact.js` calls the `siteContact` action in `backend/Code.gs` / `backend/Progress.gs` to display the current `commander`'s name and email address on file across `privacy.html`, `terms.html`, and `accessibility.html`.
- **Backend deploy note:** Redeploy the Google Apps Script web app to activate `siteContact` on the live API endpoint.
- **Media releases:** Featured Paloma Valley High School NJROTC cadets have signed media release forms on file; raw files remain private and outside this repository.
