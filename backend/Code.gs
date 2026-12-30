/**
 * Scholar Cats V6 — Google Apps Script Backend
 * Compatible with:
 *   - Highlighters & Test live sessions (create, join, ping, leave, watch, control, settings, rename, remove)
 *   - Daily Quick Hits (daily.status, daily.join, daily.resume, daily.submit, daily.correct)
 *   - Accounts (register, login, logout, me, updateProfile, listUsers)
 *   - Monthly Leaderboard, Streaks & Cosmetic Achievements (leaderboard, finalizeSession, awardManual)
 *
 * Setup:
 *   1. Open your Google Sheet > Extensions > Apps Script.
 *   2. Replace Code.gs with this file.
 *   3. In Project Settings > Script Properties, add:
 *        HOST_PASSCODE = <your secret host passcode>
 *   4. Run setupSheets() once from the editor.
 *   5. Deploy > Manage deployments > Edit > New version > Deploy (Execute as: Me, Access: Anyone).
 */

const SHEETS = {
  USERS: 'Users',
  TOKENS: 'Tokens',
  SCORES: 'ScoreEvents',
  ACHIEVEMENTS: 'Achievements',
  SESSIONS: 'Sessions',
  PARTICIPANTS: 'Participants',
  DAILY: 'DailyAttempts',
};

const ACHIEVEMENT_DEFS = {
  joel_torres: {
    id: 'joel_torres',
    name: 'Joel Torres Award',
    icon: '🏅',
    description: 'Scored 5/50 or lower on a Test.',
    cosmetic: true,
  },
  perfectionist: {
    id: 'perfectionist',
    name: 'Perfectionist',
    icon: '⭐',
    description: 'Scored 100% on Highlighters or 50/50 on a Test.',
    cosmetic: true,
  },
  quick_draw: {
    id: 'quick_draw',
    name: 'Quick Draw',
    icon: '⚡',
    description: 'Scored 5/5 on Quick Hits.',
    cosmetic: true,
  },
  hot_streak: {
    id: 'hot_streak',
    name: 'Hot Streak',
    icon: '👑',
    description: 'Held #1 on the weekly leaderboard for 3+ weeks in a row.',
    cosmetic: true,
  },
  first_point: {
    id: 'first_point',
    name: 'On the Board',
    icon: '🐾',
    description: 'Earned your first positive point on the leaderboard.',
    cosmetic: true,
  },
};

const DEFAULT_PASSCODE = 'CHANGE_ME_IN_SCRIPT_PROPERTIES';
const TOKEN_TTL_DAYS = 30;
const HASH_ROUNDS = 250;
const MAX_AVATAR_LEN = 45000;
const PACIFIC_TZ = 'America/Los_Angeles';

// Fallback questions if a separate DailyBank sheet is not populated.
// Host can populate a sheet named 'DailyBank' with columns: question | answer | category | opt1 | opt2 | opt3
const FALLBACK_DAILY = [
  ['What does NJROTC stand for?', 'Naval Junior Reserve Officers Training Corps', 'Program', 'National Junior Reserve Officer Training Center', 'Naval Joint Reserve Officer Training Corps', 'Navy Junior Reserve Operations Training Corps'],
  ['Who is the Commander in Chief of the U.S. Armed Forces?', 'The President of the United States', 'Government', 'The Secretary of Defense', 'The Chairman of the Joint Chiefs of Staff', 'The Vice President'],
  ['What are the three core values of the U.S. Navy?', 'Honor, Courage, and Commitment', 'Leadership', 'Duty, Honor, and Country', 'Integrity, Service, and Excellence', 'Respect, Loyalty, and Discipline'],
  ['What is the highest enlisted rank in the U.S. Navy?', 'Master Chief Petty Officer of the Navy', 'Ranks', 'Fleet Master Chief', 'Senior Chief Petty Officer', 'Command Master Chief'],
  ['Which direction does the eagle face on a U.S. Navy officer cap device?', 'To the wearer’s right', 'Uniforms', 'To the wearer’s left', 'Straight ahead', 'Alternates by rank'],
];

// ---------------- HTTP ENTRY ----------------

function doGet() {
  return json_({ ok: true, service: 'Scholar Cats V6 API', version: 6 });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.tryLock(15000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = String(body.action || '').trim();
    const handlers = {
      // Accounts
      register: handleRegister_,
      login: handleLogin_,
      logout: handleLogout_,
      me: handleMe_,
      updateProfile: handleUpdateProfile_,
      listUsers: handleListUsers_,

      // Leaderboard & Scoring
      leaderboard: handleLeaderboard_,
      finalizeSession: handleFinalizeSession_,
      awardManual: handleAwardManual_,

      // Live sessions (Highlighters & Test)
      create: handleCreateSession_,
      join: handleJoinSession_,
      ping: handlePing_,
      leave: handleLeave_,
      watch: handleWatch_,
      control: handleControl_,
      settings: handleSettings_,
      rename: handleRename_,
      remove: handleRemove_,

      // Daily Quick Hits
      'daily.status': handleDailyStatus_,
      'daily.join': handleDailyJoin_,
      'daily.resume': handleDailyResume_,
      'daily.submit': handleDailySubmit_,
      'daily.correct': handleDailyCorrect_,
    };
    const fn = handlers[action];
    if (!fn) return json_({ ok: false, error: 'Unknown action: ' + action });
    return json_(fn(body));
  } catch (err) {
    return json_({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---------------- SHEET SETUP ----------------

function setupSheets() {
  const ss = getSpreadsheet_();
  ensureSheet_(ss, SHEETS.USERS, [
    'userId', 'email', 'passwordHash', 'salt', 'firstName', 'lastName',
    'displayName', 'avatar', 'role', 'createdAt',
  ]);
  ensureSheet_(ss, SHEETS.TOKENS, [
    'tokenHash', 'userId', 'expiresAt', 'createdAt',
  ]);
  ensureSheet_(ss, SHEETS.SCORES, [
    'eventId', 'userId', 'source', 'sessionCode', 'monthKey', 'weekKey',
    'correct', 'total', 'top3', 'wroteCorrection', 'points', 'note', 'createdAt',
  ]);
  ensureSheet_(ss, SHEETS.ACHIEVEMENTS, [
    'userId', 'achievementId', 'unlockedAt', 'source',
  ]);
  ensureSheet_(ss, SHEETS.SESSIONS, [
    'code', 'key', 'set', 'status', 'minutes', 'questions', 'mode',
    'startedAt', 'elapsedBefore', 'awarded', 'createdAt',
  ]);
  ensureSheet_(ss, SHEETS.PARTICIPANTS, [
    'code', 'id', 'userId', 'name', 'progress', 'score', 'answers',
    'recall', 'wrong', 'joinedAt', 'updatedAt',
  ]);
  ensureSheet_(ss, SHEETS.DAILY, [
    'id', 'date', 'userId', 'name', 'questionsJson', 'answersJson',
    'correctionsJson', 'score', 'finished', 'eventId', 'createdAt', 'updatedAt',
  ]);
  return 'OK';
}

function getSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  throw new Error('No spreadsheet found. Bind this script to a Google Sheet or set SPREADSHEET_ID in Script Properties.');
}

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.setFrozenRows(1);
  } else if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.setFrozenRows(1);
  }
  return sh;
}

function getSheet_(name) {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(name);
  if (!sh) { setupSheets(); sh = ss.getSheetByName(name); }
  return sh;
}

function readTable_(sheetName) {
  const sh = getSheet_(sheetName);
  if (!sh || sh.getLastRow() < 2) return [];
  const values = sh.getDataRange().getValues();
  const headers = values[0];
  return values.slice(1).map((row, idx) => {
    const obj = { _row: idx + 2 };
    headers.forEach((h, i) => { obj[h] = row[i]; });
    return obj;
  });
}

function appendObj_(sheetName, obj) {
  const sh = getSheet_(sheetName);
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  sh.appendRow(headers.map(h => obj[h] !== undefined ? obj[h] : ''));
}

function updateRow_(sheetName, rowIndex, patch) {
  const sh = getSheet_(sheetName);
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  headers.forEach((h, i) => {
    if (patch[h] !== undefined) sh.getRange(rowIndex, i + 1).setValue(patch[h]);
  });
}

// ---------------- SECURITY & UTILS ----------------

function getHostPasscode_() {
  return PropertiesService.getScriptProperties().getProperty('HOST_PASSCODE') || DEFAULT_PASSCODE;
}

function assertHostPasscode_(passcode) {
  if (String(passcode || '') !== getHostPasscode_()) throw new Error('Invalid host passcode.');
}

function assertHostAccess_(body) {
  if (body.passcode) { assertHostPasscode_(body.passcode); return null; }
  const s = findSession_(body.code);
  if (!s || s.key !== body.key) throw new Error('Invalid host session.');
  return s;
}

function sha256Hex_(input) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(input), Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}

function hashPassword_(password, salt) {
  let h = salt + ':' + password;
  for (let i = 0; i < HASH_ROUNDS; i++) h = sha256Hex_(h + ':' + salt);
  return h;
}

function issueToken_(userId) {
  const raw = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  const now = new Date();
  const expires = new Date(now.getTime() + TOKEN_TTL_DAYS * 86400000);
  appendObj_(SHEETS.TOKENS, {
    tokenHash: sha256Hex_(raw),
    userId,
    expiresAt: expires.toISOString(),
    createdAt: now.toISOString(),
  });
  return raw;
}

function getUserByToken_(token) {
  if (!token) return null;
  const hash = sha256Hex_(String(token));
  const now = Date.now();
  const rec = readTable_(SHEETS.TOKENS).find(t => t.tokenHash === hash);
  if (!rec || new Date(rec.expiresAt).getTime() < now) return null;
  return readTable_(SHEETS.USERS).find(u => u.userId === rec.userId) || null;
}

function requireUser_(token) {
  const u = getUserByToken_(token);
  if (!u) throw new Error('Please sign in again.');
  return u;
}

function sanitizeAvatar_(avatar) {
  const v = String(avatar || '').trim();
  if (!v) return 'preset:cat-crimson';
  if (/^preset:[a-z0-9-]+$/i.test(v)) return v;
  if (v.startsWith('data:image/') && v.length <= MAX_AVATAR_LEN) return v;
  throw new Error('Avatar image is too large or invalid.');
}

function publicUser_(u, includeEmail) {
  const out = {
    userId: u.userId,
    firstName: String(u.firstName || ''),
    lastName: String(u.lastName || ''),
    fullName: (String(u.firstName || '') + ' ' + String(u.lastName || '')).trim(),
    displayName: String(u.displayName || u.firstName || 'Cadet'),
    avatar: String(u.avatar || 'preset:cat-crimson'),
    role: String(u.role || 'student'),
  };
  if (includeEmail) out.email = String(u.email || '');
  return out;
}

function monthKeyOf_(date) {
  const d = date ? new Date(date) : new Date();
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}

function weekKeyOf_(date) {
  const d = date ? new Date(date) : new Date();
  const copy = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = copy.getUTCDay() || 7;
  copy.setUTCDate(copy.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(copy.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((copy - yearStart) / 86400000) + 1) / 7);
  return copy.getUTCFullYear() + '-W' + String(weekNo).padStart(2, '0');
}

function prevWeekKey_(weekKey) {
  const m = /^(\d{4})-W(\d{2})$/.exec(String(weekKey || ''));
  if (!m) return '';
  const jan4 = new Date(Date.UTC(Number(m[1]), 0, 4));
  const day = jan4.getUTCDay() || 7;
  const monday = new Date(jan4.getTime() + ((Number(m[2]) - 1) * 7 - (day - 1)) * 86400000);
  monday.setUTCDate(monday.getUTCDate() - 7);
  return weekKeyOf_(monday);
}

function norm_(s) {
  return String(s || '').toLowerCase().split('•').map(x => x.replace(/[^a-z0-9]/g, '')).sort().join('|');
}

// ---------------- SCORING SHEET ----------------

function scoreHighlighter_(correct, total, top3) {
  const pct = total > 0 ? (correct / total) * 100 : 0;
  let pts = 0;
  if (pct >= 100) pts = 2;
  else if (pct >= 90) pts = 1;
  else if (pct < 70) pts = -2;
  else if (pct < 80) pts = -1;
  if (top3) pts += 1;
  return { points: pts, pct: Math.round(pct * 10) / 10 };
}

function scoreTest_(correct, total, top3) {
  const scaled = total === 50 ? correct : Math.round((correct / (total || 50)) * 50);
  let pts = 0;
  if (scaled >= 50) pts = 3;
  else if (scaled >= 40) pts = 2;
  else if (scaled >= 30) pts = 1;
  else pts = -1;
  if (top3) pts += 1;
  return { points: pts, scaled };
}

function scoreQuickHits_(correct, total, wroteCorrection) {
  const t = Number(total || 5);
  const c = Math.max(0, Math.min(t, Number(correct || 0)));
  let pts = 0;
  if (c >= 5) pts = 2;
  else if (c >= 3) pts = 1;
  else if (c >= 1) pts = 0;
  else pts = -1;
  if (c < t && !wroteCorrection) pts -= 1;
  return { points: pts };
}

function unlockAchievement_(userId, achievementId, source) {
  if (!userId || !ACHIEVEMENT_DEFS[achievementId]) return false;
  const exists = readTable_(SHEETS.ACHIEVEMENTS)
    .some(a => a.userId === userId && a.achievementId === achievementId);
  if (exists) return false;
  appendObj_(SHEETS.ACHIEVEMENTS, {
    userId,
    achievementId,
    unlockedAt: new Date().toISOString(),
    source: source || '',
  });
  return true;
}

function userAchievements_(userId) {
  return readTable_(SHEETS.ACHIEVEMENTS)
    .filter(a => a.userId === userId)
    .map(r => Object.assign({}, ACHIEVEMENT_DEFS[r.achievementId] || {
      id: r.achievementId, name: r.achievementId, icon: '🏅', description: '', cosmetic: true,
    }, { unlockedAt: r.unlockedAt }));
}

function recordScoreEvent_(opts) {
  const now = new Date();
  const source = String(opts.source || 'highlighter').toLowerCase();
  const event = {
    eventId: 'evt_' + Utilities.getUuid().slice(0, 12),
    userId: opts.userId,
    source,
    sessionCode: String(opts.sessionCode || ''),
    monthKey: opts.monthKey || monthKeyOf_(now),
    weekKey: opts.weekKey || weekKeyOf_(now),
    correct: opts.correct !== undefined ? Number(opts.correct) : '',
    total: opts.total !== undefined ? Number(opts.total) : '',
    top3: opts.top3 ? 'Yes' : 'No',
    wroteCorrection: opts.wroteCorrection === false ? 'No' : (opts.wroteCorrection === true ? 'Yes' : ''),
    points: Number(opts.points || 0),
    note: String(opts.note || ''),
    createdAt: now.toISOString(),
  };
  appendObj_(SHEETS.SCORES, event);

  const unlocked = [];
  if (event.points > 0 && unlockAchievement_(opts.userId, 'first_point', source)) unlocked.push(ACHIEVEMENT_DEFS.first_point);
  if (source === 'highlighter' && opts.total > 0 && (opts.correct / opts.total) * 100 >= 100) {
    if (unlockAchievement_(opts.userId, 'perfectionist', source)) unlocked.push(ACHIEVEMENT_DEFS.perfectionist);
  }
  if (source === 'test') {
    const scaled = Number(opts.total) === 50 ? Number(opts.correct) : Math.round((Number(opts.correct) / (Number(opts.total) || 50)) * 50);
    if (scaled >= 50 && unlockAchievement_(opts.userId, 'perfectionist', source)) unlocked.push(ACHIEVEMENT_DEFS.perfectionist);
    if (scaled <= 5 && unlockAchievement_(opts.userId, 'joel_torres', source)) unlocked.push(ACHIEVEMENT_DEFS.joel_torres);
  }
  if (source === 'quickhits' && Number(opts.correct) >= 5) {
    if (unlockAchievement_(opts.userId, 'quick_draw', source)) unlocked.push(ACHIEVEMENT_DEFS.quick_draw);
  }
  return { event, unlocked };
}

// ---------------- ACCOUNT HANDLERS ----------------

function handleRegister_(body) {
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const firstName = String(body.firstName || '').trim();
  const lastName = String(body.lastName || '').trim();
  const displayName = String(body.displayName || '').trim() || (firstName + (lastName ? ' ' + lastName[0] + '.' : '')).trim();
  const avatar = sanitizeAvatar_(body.avatar || 'preset:cat-crimson');

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.');
  if (password.length < 6) throw new Error('Password must be at least 6 characters.');
  if (!firstName || !lastName) throw new Error('Enter your first and last name.');
  if (displayName.length > 32) throw new Error('Display name must be 32 characters or fewer.');

  const users = readTable_(SHEETS.USERS);
  if (users.some(u => String(u.email || '').toLowerCase() === email)) {
    throw new Error('An account with that email already exists.');
  }

  const userId = 'u_' + Utilities.getUuid().slice(0, 12);
  const salt = Utilities.getUuid();
  const user = {
    userId,
    email,
    passwordHash: hashPassword_(password, salt),
    salt,
    firstName,
    lastName,
    displayName,
    avatar,
    role: 'student',
    createdAt: new Date().toISOString(),
  };
  appendObj_(SHEETS.USERS, user);
  const token = issueToken_(userId);
  return { ok: true, token, user: publicUser_(user, true), achievements: [] };
}

function handleLogin_(body) {
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (!email || !password) throw new Error('Enter your email and password.');
  const user = readTable_(SHEETS.USERS).find(u => String(u.email || '').toLowerCase() === email);
  if (!user) throw new Error('Invalid email or password.');
  if (hashPassword_(password, String(user.salt || '')) !== String(user.passwordHash || '')) {
    throw new Error('Invalid email or password.');
  }
  const token = issueToken_(user.userId);
  return {
    ok: true,
    token,
    user: publicUser_(user, true),
    achievements: userAchievements_(user.userId),
    summary: buildUserSummary_(user.userId),
  };
}

function handleLogout_(body) {
  const token = String(body.token || '');
  if (token) {
    const hash = sha256Hex_(token);
    const rec = readTable_(SHEETS.TOKENS).find(t => t.tokenHash === hash);
    if (rec) getSheet_(SHEETS.TOKENS).deleteRow(rec._row);
  }
  return { ok: true };
}

function handleMe_(body) {
  const user = requireUser_(body.token);
  return {
    ok: true,
    user: publicUser_(user, true),
    achievements: userAchievements_(user.userId),
    summary: buildUserSummary_(user.userId),
  };
}

function handleUpdateProfile_(body) {
  const user = requireUser_(body.token);
  const patch = {};
  if (body.firstName !== undefined) {
    const fn = String(body.firstName || '').trim();
    if (!fn) throw new Error('First name cannot be empty.');
    patch.firstName = fn;
  }
  if (body.lastName !== undefined) {
    const ln = String(body.lastName || '').trim();
    if (!ln) throw new Error('Last name cannot be empty.');
    patch.lastName = ln;
  }
  if (body.displayName !== undefined) {
    const dn = String(body.displayName || '').trim();
    if (!dn) throw new Error('Display name cannot be empty.');
    if (dn.length > 32) throw new Error('Display name must be 32 characters or fewer.');
    patch.displayName = dn;
  }
  if (body.avatar !== undefined) patch.avatar = sanitizeAvatar_(body.avatar);
  updateRow_(SHEETS.USERS, user._row, patch);
  const updated = Object.assign({}, user, patch);
  return {
    ok: true,
    user: publicUser_(updated, true),
    achievements: userAchievements_(user.userId),
    summary: buildUserSummary_(user.userId),
  };
}

function handleListUsers_(body) {
  assertHostAccess_(body);
  return { ok: true, users: readTable_(SHEETS.USERS).map(u => publicUser_(u, false)) };
}

// ---------------- STREAKS & LEADERBOARD ----------------

function computeWeeklyLeaderStreaks_(allScores) {
  const byWeek = {};
  allScores.forEach(s => {
    const wk = String(s.weekKey || '');
    if (!wk || !s.userId) return;
    if (!byWeek[wk]) byWeek[wk] = {};
    byWeek[wk][s.userId] = (byWeek[wk][s.userId] || 0) + Number(s.points || 0);
  });
  const weeks = Object.keys(byWeek).sort();
  const leadersByWeek = {};
  weeks.forEach(wk => {
    const entries = Object.keys(byWeek[wk]).map(uid => [uid, byWeek[wk][uid]]);
    entries.sort((a, b) => b[1] - a[1]);
    if (entries.length && entries[0][1] > 0) {
      const topScore = entries[0][1];
      leadersByWeek[wk] = entries.filter(e => e[1] === topScore).map(e => e[0]);
    } else {
      leadersByWeek[wk] = [];
    }
  });
  const streakByUser = {};
  if (weeks.length) {
    const latest = weeks[weeks.length - 1];
    (leadersByWeek[latest] || []).forEach(uid => {
      let count = 0;
      let cursor = latest;
      while (cursor && (leadersByWeek[cursor] || []).includes(uid)) {
        count++;
        cursor = prevWeekKey_(cursor);
      }
      streakByUser[uid] = count;
    });
  }
  return { streakByUser };
}

function buildUserSummary_(userId) {
  const month = monthKeyOf_(new Date());
  const all = readTable_(SHEETS.SCORES);
  const breakdown = { highlighter: 0, test: 0, quickhits: 0, total: 0 };
  all.filter(s => s.userId === userId && String(s.monthKey) === month).forEach(s => {
    const p = Number(s.points || 0);
    if (breakdown[s.source] !== undefined) breakdown[s.source] += p;
    breakdown.total += p;
  });
  const { streakByUser } = computeWeeklyLeaderStreaks_(all);
  const recent = all
    .filter(s => s.userId === userId)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 12)
    .map(s => ({
      source: s.source,
      monthKey: s.monthKey,
      correct: s.correct,
      total: s.total,
      points: Number(s.points || 0),
      note: s.note,
      createdAt: s.createdAt,
    }));
  return { month, breakdown, top1Weeks: streakByUser[userId] || 0, recent };
}

function handleLeaderboard_(body) {
  const currentMonth = monthKeyOf_(new Date());
  const month = /^\d{4}-\d{2}$/.test(String(body.month || '')) ? String(body.month) : currentMonth;
  const sourceFilter = ['highlighter', 'test', 'quickhits'].includes(String(body.source || '').toLowerCase())
    ? String(body.source).toLowerCase()
    : 'all';

  const users = readTable_(SHEETS.USERS);
  const allScores = readTable_(SHEETS.SCORES);
  const allAch = readTable_(SHEETS.ACHIEVEMENTS);
  const { streakByUser } = computeWeeklyLeaderStreaks_(allScores);

  Object.keys(streakByUser).forEach(uid => {
    if (streakByUser[uid] >= 3) unlockAchievement_(uid, 'hot_streak', 'streak');
  });

  const monthsSet = {};
  monthsSet[currentMonth] = true;
  allScores.forEach(s => { if (s.monthKey) monthsSet[String(s.monthKey)] = true; });
  const months = Object.keys(monthsSet).sort().reverse();

  const totals = {};
  const bySource = {};
  allScores.forEach(s => {
    if (String(s.monthKey) !== month) return;
    const uid = String(s.userId || '');
    if (!uid) return;
    if (!bySource[uid]) bySource[uid] = { highlighter: 0, test: 0, quickhits: 0, events: 0 };
    const pts = Number(s.points || 0);
    if (bySource[uid][s.source] !== undefined) bySource[uid][s.source] += pts;
    bySource[uid].events += 1;
    if (sourceFilter === 'all' || s.source === sourceFilter) {
      totals[uid] = (totals[uid] || 0) + pts;
    }
  });

  const achByUser = {};
  allAch.forEach(a => {
    if (!achByUser[a.userId]) achByUser[a.userId] = [];
    const def = ACHIEVEMENT_DEFS[a.achievementId];
    if (def) achByUser[a.userId].push(def);
  });

  const rows = users.map(u => {
    const uid = u.userId;
    const bs = bySource[uid] || { highlighter: 0, test: 0, quickhits: 0, events: 0 };
    return {
      userId: uid,
      displayName: String(u.displayName || u.firstName || 'Cadet'),
      fullName: (String(u.firstName || '') + ' ' + String(u.lastName || '')).trim(),
      avatar: String(u.avatar || 'preset:cat-crimson'),
      score: totals[uid] || 0,
      highlighter: bs.highlighter,
      test: bs.test,
      quickhits: bs.quickhits,
      events: bs.events,
      top1Weeks: streakByUser[uid] || 0,
      achievements: achByUser[uid] || [],
    };
  }).filter(r => r.events > 0 || r.score !== 0 || r.achievements.length > 0);

  rows.sort((a, b) => b.score - a.score || b.top1Weeks - a.top1Weeks || a.displayName.localeCompare(b.displayName));
  return {
    ok: true,
    month,
    currentMonth,
    source: sourceFilter,
    months,
    rows,
    achievementDefs: Object.keys(ACHIEVEMENT_DEFS).map(k => ACHIEVEMENT_DEFS[k]),
  };
}

// ---------------- MANUAL AWARD & FINALIZE ----------------

function handleAwardManual_(body) {
  const s = assertHostAccess_(body);
  const userId = String(body.userId || '');
  const user = readTable_(SHEETS.USERS).find(u => u.userId === userId);
  if (!user) throw new Error('Student account not found.');

  const source = String(body.source || '').toLowerCase();
  if (!['highlighter', 'test', 'quickhits'].includes(source)) {
    throw new Error('Source must be highlighter, test, or quickhits.');
  }
  const total = Number(body.total || (source === 'quickhits' ? 5 : 50));
  const correct = Number(body.correct || 0);
  const top3 = Boolean(body.top3);
  const wroteCorrection = body.wroteCorrection !== false;
  let points = 0;
  if (source === 'highlighter') points = scoreHighlighter_(correct, total, top3).points;
  else if (source === 'test') points = scoreTest_(correct, total, top3).points;
  else points = scoreQuickHits_(correct, total, wroteCorrection).points;

  const { event, unlocked } = recordScoreEvent_({
    userId,
    source,
    sessionCode: body.sessionCode || (s ? s.code : ''),
    correct,
    total,
    top3,
    wroteCorrection,
    points,
    note: String(body.note || ('Manual ' + source + ' award')),
  });
  return { ok: true, points, event, unlocked, user: publicUser_(user, false) };
}

function handleFinalizeSession_(body) {
  const s = assertHostAccess_(body);
  if (!s) throw new Error('Session code and key required.');
  if (s.awarded === 'Yes') throw new Error('Points for this session have already been awarded.');

  const source = String(body.mode || s.mode || 'highlighter').toLowerCase() === 'test' ? 'test' : 'highlighter';
  const totalQ = Number(s.questions || 50);
  const parts = readTable_(SHEETS.PARTICIPANTS)
    .filter(p => String(p.code) === String(s.code) && p.score !== '')
    .sort((a, b) => Number(b.score) - Number(a.score) || String(a.name).localeCompare(String(b.name)));

  const awardedList = [];
  const skipped = [];
  parts.forEach((p, idx) => {
    const uid = String(p.userId || '');
    if (!uid) { skipped.push(String(p.name)); return; }
    const top3 = idx < 3;
    const correct = Number(p.score);
    const res = source === 'test'
      ? scoreTest_(correct, totalQ, top3)
      : scoreHighlighter_(correct, totalQ, top3);
    const { unlocked } = recordScoreEvent_({
      userId: uid,
      source,
      sessionCode: s.code,
      correct,
      total: totalQ,
      top3,
      points: res.points,
      note: 'Session ' + s.code + ' (' + source + ')' + (top3 ? ' · Top 3 +1' : ''),
    });
    awardedList.push({ name: p.name, userId: uid, score: correct, total: totalQ, top3, points: res.points, unlocked });
  });

  updateRow_(SHEETS.SESSIONS, s._row, { awarded: 'Yes', mode: source, status: 'stopped', startedAt: '' });
  return { ok: true, source, awarded: awardedList, skipped };
}

// ---------------- LIVE SESSION HANDLERS (V6 COMPATIBLE) ----------------

function findSession_(code) {
  const c = String(code || '').trim().toUpperCase();
  return readTable_(SHEETS.SESSIONS).find(s => String(s.code).toUpperCase() === c) || null;
}

function remainingSeconds_(s) {
  const total = Number(s.minutes || 45) * 60;
  let elapsed = Number(s.elapsedBefore || 0);
  if (s.status === 'running' && s.startedAt) elapsed += (Date.now() - new Date(s.startedAt).getTime()) / 1000;
  return Math.max(0, Math.round(total - elapsed));
}

function randomCode_() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function handleCreateSession_(body) {
  assertHostPasscode_(body.passcode);
  const mode = String(body.mode || 'highlighter').toLowerCase() === 'test' ? 'test' : 'highlighter';
  const code = randomCode_();
  const key = Utilities.getUuid();
  const set = Math.floor(Math.random() * 100000);
  appendObj_(SHEETS.SESSIONS, {
    code, key, set,
    status: 'waiting',
    minutes: Number(body.minutes || 45),
    questions: Number(body.questions || 50),
    mode,
    startedAt: '',
    elapsedBefore: 0,
    awarded: 'No',
    createdAt: new Date().toISOString(),
  });
  return { ok: true, code, key, mode };
}

function handleJoinSession_(body) {
  const s = findSession_(body.code);
  if (!s) throw new Error('Session not found.');
  if (s.status === 'stopped') throw new Error('This session has ended.');
  const user = getUserByToken_(body.authToken || body.token);
  const name = String(body.name || (user ? user.displayName : '')).trim();
  if (!name) throw new Error('Enter your name.');
  const id = 'p_' + Utilities.getUuid().slice(0, 12);
  appendObj_(SHEETS.PARTICIPANTS, {
    code: s.code,
    id,
    userId: user ? user.userId : '',
    name,
    progress: 'Joined',
    score: '',
    answers: '',
    recall: '',
    wrong: '',
    joinedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  return {
    ok: true,
    id,
    set: Number(s.set),
    questions: Number(s.questions || 50),
    minutes: Number(s.minutes || 45),
    mode: String(s.mode || 'highlighter'),
    remaining: remainingSeconds_(s),
    status: String(s.status),
  };
}

function handlePing_(body) {
  const s = findSession_(body.code);
  if (!s) throw new Error('Session not found.');
  const parts = readTable_(SHEETS.PARTICIPANTS).filter(p => String(p.code) === String(s.code));
  const me = parts.find(p => p.id === body.id);
  if (!me) throw new Error('Participant not found.');

  const patch = { progress: String(body.progress || me.progress), updatedAt: new Date().toISOString() };
  let saved = false;
  if (body.score !== undefined && body.score !== null && body.score !== '') {
    patch.score = Number(body.score);
    patch.answers = body.answers ? JSON.stringify(body.answers).slice(0, 45000) : me.answers;
    if (body.recall !== undefined) patch.recall = body.recall;
    if (body.wrong !== undefined) patch.wrong = String(body.wrong);
    saved = true;
  }
  updateRow_(SHEETS.PARTICIPANTS, me._row, patch);

  const updatedParts = readTable_(SHEETS.PARTICIPANTS).filter(p => String(p.code) === String(s.code));
  const remaining = remainingSeconds_(s);
  const status = (s.status === 'running' && remaining <= 0) ? 'stopped' : String(s.status);
  if (status === 'stopped' && s.status !== 'stopped') {
    updateRow_(SHEETS.SESSIONS, s._row, { status: 'stopped', elapsedBefore: Number(s.minutes || 45) * 60 });
  }
  return {
    ok: true,
    status,
    name: String(me.name),
    questions: Number(s.questions || 50),
    minutes: Number(s.minutes || 45),
    remaining,
    saved,
    board: updatedParts.map(p => ({ name: String(p.name), score: p.score === '' ? '' : Number(p.score) })),
    joined: updatedParts.length,
    finished: updatedParts.filter(p => p.score !== '').length,
  };
}

function handleLeave_(body) {
  const s = findSession_(body.code);
  if (!s) return { ok: true };
  const p = readTable_(SHEETS.PARTICIPANTS).find(r => String(r.code) === String(s.code) && r.id === body.id);
  if (p) getSheet_(SHEETS.PARTICIPANTS).deleteRow(p._row);
  return { ok: true };
}

function handleWatch_(body) {
  const s = assertHostAccess_(body);
  const parts = readTable_(SHEETS.PARTICIPANTS).filter(p => String(p.code) === String(s.code));
  return {
    ok: true,
    status: String(s.status),
    minutes: Number(s.minutes || 45),
    questions: Number(s.questions || 50),
    mode: String(s.mode || 'highlighter'),
    awarded: s.awarded === 'Yes',
    remaining: remainingSeconds_(s),
    people: parts.map(p => ({
      id: p.id,
      userId: String(p.userId || ''),
      name: String(p.name),
      progress: String(p.progress),
      score: p.score === '' ? '' : Number(p.score),
      recall: p.recall === '' ? undefined : p.recall,
      wrong: String(p.wrong || ''),
    })),
  };
}

function handleControl_(body) {
  const s = assertHostAccess_(body);
  const next = String(body.status || '');
  const now = new Date();
  let elapsed = Number(s.elapsedBefore || 0);
  if (s.status === 'running' && s.startedAt) elapsed += (now.getTime() - new Date(s.startedAt).getTime()) / 1000;
  updateRow_(SHEETS.SESSIONS, s._row, {
    status: next,
    elapsedBefore: elapsed,
    startedAt: next === 'running' ? now.toISOString() : '',
  });
  return handleWatch_(body);
}

function handleSettings_(body) {
  const s = assertHostAccess_(body);
  const patch = {};
  if (body.minutes) patch.minutes = Math.max(1, Math.min(1440, Number(body.minutes)));
  if (body.questions) patch.questions = Math.max(1, Number(body.questions));
  if (body.mode && s.status === 'waiting') {
    patch.mode = String(body.mode).toLowerCase() === 'test' ? 'test' : 'highlighter';
  }
  updateRow_(SHEETS.SESSIONS, s._row, patch);
  return handleWatch_(body);
}

function handleRename_(body) {
  const s = assertHostAccess_(body);
  const name = String(body.name || '').trim().slice(0, 40);
  if (!name) throw new Error('Name cannot be empty.');
  const p = readTable_(SHEETS.PARTICIPANTS).find(r => String(r.code) === String(s.code) && r.id === body.id);
  if (!p) throw new Error('Student not found.');
  updateRow_(SHEETS.PARTICIPANTS, p._row, { name, updatedAt: new Date().toISOString() });
  return { ok: true, id: p.id, name };
}

function handleRemove_(body) {
  const s = assertHostAccess_(body);
  const p = readTable_(SHEETS.PARTICIPANTS).find(r => String(r.code) === String(s.code) && r.id === body.id);
  if (p) getSheet_(SHEETS.PARTICIPANTS).deleteRow(p._row);
  return { ok: true };
}

// ---------------- DAILY QUICK HITS (V6 COMPATIBLE) ----------------

function pacificNow_() {
  const now = new Date();
  const date = Utilities.formatDate(now, PACIFIC_TZ, 'yyyy-MM-dd');
  const hour = Number(Utilities.formatDate(now, PACIFIC_TZ, 'H'));
  return { date, hour, open: hour >= 8 && hour < 24 };
}

function dailyQuestionsForDate_(dateStr) {
  const sh = getSpreadsheet_().getSheetByName('DailyBank');
  let bank = [];
  if (sh && sh.getLastRow() >= 2) {
    bank = sh.getDataRange().getValues().slice(1).filter(r => r[0] && r[1]);
  }
  if (bank.length < 5) bank = FALLBACK_DAILY;
  const seed = Number(dateStr.replace(/-/g, '')) || 1;
  const picked = [];
  for (let i = 0; i < 5; i++) {
    const row = bank[(seed + i * 7) % bank.length];
    const opts = [String(row[1]), String(row[3] || 'Option B'), String(row[4] || 'Option C'), String(row[5] || 'Option D')];
    // Deterministic shuffle
    for (let j = opts.length - 1; j > 0; j--) {
      const k = (seed + i * 13 + j * 5) % (j + 1);
      const tmp = opts[j]; opts[j] = opts[k]; opts[k] = tmp;
    }
    picked.push({ q: String(row[0]), o: opts, c: String(row[1]) });
  }
  return picked;
}

function formatDailyAttempt_(rec, people) {
  const qs = JSON.parse(rec.questionsJson || '[]');
  const ans = JSON.parse(rec.answersJson || '[]');
  const corr = JSON.parse(rec.correctionsJson || '{}');
  const { open } = pacificNow_();
  const finished = rec.finished === 'Yes';
  const questions = qs.map((q, i) => finished
    ? { q: q.q, o: q.o, c: q.c, answer: ans[i] || '' }
    : { q: q.q, o: q.o });
  const score = Number(rec.score || 0);
  const needsCorr = qs.filter((q, i) => ans[i] !== q.c).length;
  const doneCorr = Object.keys(corr).filter(k => corr[k]).length;
  const points = finished ? scoreQuickHits_(score, qs.length || 5, doneCorr >= needsCorr).points : 0;
  return {
    ok: true,
    id: rec.id,
    date: rec.date,
    name: rec.name,
    open,
    finished,
    score,
    points,
    linked: Boolean(rec.userId),
    corrections: corr,
    questions,
    people: people || [],
  };
}

function dailyPeople_(dateStr) {
  return readTable_(SHEETS.DAILY)
    .filter(r => r.date === dateStr && r.finished === 'Yes')
    .map(r => ({ name: String(r.name), score: Number(r.score || 0) }));
}

function handleDailyStatus_() {
  const { date, open } = pacificNow_();
  return { ok: true, date, open, people: dailyPeople_(date) };
}

function handleDailyJoin_(body) {
  const { date, open } = pacificNow_();
  if (!open) throw new Error('Quick Hits opens at 8 AM Pacific.');
  const user = getUserByToken_(body.authToken || body.token);
  const name = String(body.name || (user ? user.displayName : '')).trim().slice(0, 40);
  if (!name) throw new Error('Enter your name.');
  const id = 'qh_' + Utilities.getUuid().slice(0, 12);
  const qs = dailyQuestionsForDate_(date);
  const rec = {
    id,
    date,
    userId: user ? user.userId : '',
    name,
    questionsJson: JSON.stringify(qs),
    answersJson: '[]',
    correctionsJson: '{}',
    score: 0,
    finished: 'No',
    eventId: '',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  appendObj_(SHEETS.DAILY, rec);
  return formatDailyAttempt_(rec, dailyPeople_(date));
}

function handleDailyResume_(body) {
  const rec = readTable_(SHEETS.DAILY).find(r => r.id === body.id);
  if (!rec) throw new Error('Attempt not found.');
  return formatDailyAttempt_(rec, dailyPeople_(rec.date));
}

function handleDailySubmit_(body) {
  const rec = readTable_(SHEETS.DAILY).find(r => r.id === body.id);
  if (!rec) throw new Error('Attempt not found.');
  if (rec.finished === 'Yes') return formatDailyAttempt_(rec, dailyPeople_(rec.date));
  const qs = JSON.parse(rec.questionsJson || '[]');
  const answers = Array.isArray(body.answers) ? body.answers : [];
  if (answers.filter(Boolean).length < qs.length) throw new Error('Answer all five questions.');
  const score = qs.filter((q, i) => answers[i] === q.c).length;
  const wroteCorrection = score === qs.length;

  let eventId = '';
  if (rec.userId) {
    const pts = scoreQuickHits_(score, qs.length, wroteCorrection).points;
    const { event } = recordScoreEvent_({
      userId: rec.userId,
      source: 'quickhits',
      sessionCode: rec.date,
      correct: score,
      total: qs.length,
      wroteCorrection,
      points: pts,
      note: 'Quick Hits ' + rec.date + ' (' + score + '/' + qs.length + (wroteCorrection ? '' : ' · awaiting correction -1') + ')',
    });
    eventId = event.eventId;
  }

  const patch = {
    answersJson: JSON.stringify(answers),
    score,
    finished: 'Yes',
    eventId,
    updatedAt: new Date().toISOString(),
  };
  updateRow_(SHEETS.DAILY, rec._row, patch);
  return formatDailyAttempt_(Object.assign({}, rec, patch), dailyPeople_(rec.date));
}

function handleDailyCorrect_(body) {
  const rec = readTable_(SHEETS.DAILY).find(r => r.id === body.id);
  if (!rec) throw new Error('Attempt not found.');
  const qs = JSON.parse(rec.questionsJson || '[]');
  const ans = JSON.parse(rec.answersJson || '[]');
  const corr = JSON.parse(rec.correctionsJson || '{}');
  const idx = Number(body.index);
  if (!qs[idx]) throw new Error('Question not found.');
  if (!norm_(body.answer) || norm_(body.answer) !== norm_(qs[idx].c)) {
    throw new Error('Not quite. Type the exact correct answer.');
  }
  corr[idx] = true;
  const patch = { correctionsJson: JSON.stringify(corr), updatedAt: new Date().toISOString() };
  updateRow_(SHEETS.DAILY, rec._row, patch);

  // If linked to an account and all missed questions are now corrected, remove the -1 penalty!
  if (rec.userId && rec.eventId) {
    const missedIdx = qs.map((q, i) => (ans[i] !== q.c ? i : -1)).filter(i => i >= 0);
    if (missedIdx.every(i => corr[i])) {
      const evt = readTable_(SHEETS.SCORES).find(e => e.eventId === rec.eventId);
      if (evt && evt.wroteCorrection !== 'Yes') {
        const score = Number(rec.score || 0);
        const newPts = scoreQuickHits_(score, qs.length, true).points;
        updateRow_(SHEETS.SCORES, evt._row, {
          wroteCorrection: 'Yes',
          points: newPts,
          note: 'Quick Hits ' + rec.date + ' (' + score + '/' + qs.length + ' · corrected)',
        });
      }
    }
  }
  return formatDailyAttempt_(Object.assign({}, rec, patch), dailyPeople_(rec.date));
}
