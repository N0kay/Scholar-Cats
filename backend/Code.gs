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

const TOKEN_TTL_HOURS = 8;
const MAX_AVATAR_LEN = 45000;
const PACIFIC_TZ = 'America/Los_Angeles';

// Fallback questions if a separate DailyBank sheet is not populated.
// Host can populate a sheet named 'DailyBank' with columns: question | answer | category | opt1 | opt2 | opt3


// ---------------- HTTP ENTRY ----------------

function doGet() {
  return json_({ ok: true, service: 'Scholar Cats V6 API', version: 6 });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  requestCache_ = {};
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = String(body.action || '').trim();
    const heartbeat=action==='ping' && body.score==null && body.clockOnly===true;
    if (!heartbeat && !['leaderboard','daily.status','daily.resume','me','watch','portal','profile','listUsers','progress','danger','siteContact','brawl.questions'].includes(action) && !lock.tryLock(15000)) throw Error('Busy, please retry.');
    const handlers = {
      portal: portal_, leadership: leadership_, profile: profile_,
      progress: progress_, danger: danger_, deleteAccount: deleteAccount_,
      siteContact: siteContact_,
      // Accounts
      'email.challenge': emailChallenge_,
      'email.verify': emailVerify_,
      logout: handleLogout_,
      me: handleMe_,
      updateProfile: handleUpdateProfile_,
      listUsers: handleListUsers_,

      // Leaderboard & Scoring
      leaderboard: handleLeaderboard_,
      finalizeSession: handleFinalizeSession_,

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

      // Independent Brain Brawl Trainer
      'brawl.questions': handleBrawlQuestions_,
    };
    if(['register','updateProfile','rename'].includes(action)) {
      [body.firstName,body.lastName,body.displayName,body.name].filter(Boolean).forEach(checkName_);
    }
    if (action==='listUsers' && !isStaff_(requireUser_(body.authToken||body.token)))
      throw Error('Command access required.');
    const fn = handlers[action];
    if (!Object.prototype.hasOwnProperty.call(handlers,action)) return json_({ ok: false, error: 'Unknown action: ' + action });
    if(action==='portal' || action==='leadership') body.id=String(body.id||'');
    return json_(fn(body));
  } catch (err) {
    return json_({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    try { if (lock.hasLock()) { SpreadsheetApp.flush(); lock.releaseLock(); } } catch (_) {}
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
      'displayName', 'avatar', 'role', 'createdAt', 'title', 'emailVerifiedAt',
  ]);
  ensureSheet_(ss, SHEETS.TOKENS, [
    'tokenHash', 'userId', 'expiresAt', 'createdAt',
  ]);
  ensureSheet_(ss, SHEETS.SCORES, [
    'eventId', 'userId', 'source', 'sessionCode', 'monthKey', 'weekKey',
    'correct', 'total', 'top3', 'wroteCorrection', 'points', 'note', 'createdAt', 'topics', 'wrong', 'recall', 'attempt',
  ]);
  ensureSheet_(ss, SHEETS.ACHIEVEMENTS, [
    'userId', 'achievementId', 'unlockedAt', 'source',
  ]);
  ensureSheet_(ss, SHEETS.SESSIONS, [
    'code', 'key', 'set', 'status', 'minutes', 'questions', 'mode',
    'startedAt', 'elapsedBefore', 'awarded', 'createdAt', 'focus',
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
  if(requestCache_.spreadsheet)return requestCache_.spreadsheet;
  return requestCache_.spreadsheet=openSpreadsheet_();
}

function openSpreadsheet_() {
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
  const existing = sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
  const missing = headers.filter(h => !existing.includes(h));
  if (missing.length) sh.getRange(1,existing.length+1,1,missing.length).setValues([missing]);
  return sh;
}

let requestCache_ = {};
function getSheet_(name) {
  if(requestCache_['sheet:'+name])return requestCache_['sheet:'+name];
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(name);
  if (!sh) { setupSheets(); sh = ss.getSheetByName(name); }
  return requestCache_['sheet:'+name]=sh;
}

function readTable_(sheetName) {
  if (requestCache_[sheetName]) return requestCache_[sheetName];
  const sh = getSheet_(sheetName);
  if (!sh || sh.getLastRow() < 2) return [];
  const values = sh.getDataRange().getValues();
  const headers = values[0];
  requestCache_['headers:'+sheetName]=headers;
  return requestCache_[sheetName] = values.slice(1).map((row, idx) => {
    const obj = { _row: idx + 2 };
    headers.forEach((h, i) => { obj[h] = row[i] instanceof Date ? (h === 'date' ? day_(row[i]) : row[i].toISOString()) : row[i]; });
    return obj;
  });
}

function headersFor_(name,sh) {
  const key='headers:'+name;
  return requestCache_[key] || (requestCache_[key]=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0]);
}

function appendObj_(sheetName, obj) {
  const sh = getSheet_(sheetName);
  const headers = headersFor_(sheetName,sh);
  sh.appendRow(headers.map(h => cell_(obj[h])));
  if (requestCache_[sheetName]) requestCache_[sheetName].push(Object.assign({_row:sh.getLastRow()},obj));
}

function updateRow_(sheetName, rowIndex, patch) {
  const sh = getSheet_(sheetName);
  const headers = headersFor_(sheetName,sh);
  const range = sh.getRange(rowIndex,1,1,headers.length);
  const existing=requestCache_[sheetName]?.find(r=>r._row===rowIndex);
  const row=existing?headers.map(h=>existing[h]):range.getValues()[0];
  range.setValues([headers.map((h,i)=>cell_(patch[h] === undefined ? row[i] : patch[h]))]);
  if(existing) Object.assign(existing,patch);
}

function cell_(v) {
  if (typeof v === 'string' && /^[\s]*[=+@-]/.test(v)) return "'" + v;
  return v === undefined ? '' : v;
}

function assertHostAccess_(body) {
  const s = findSession_(body.code);
  if (!s || s.key !== body.key) throw new Error('Invalid host session.');
  if(!String(s.key).startsWith('staff:') || !isStaff_(requireUser_(body.authToken))) throw Error('Command access required.');
  return s;
}

function sha256Hex_(input) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(input), Utilities.Charset.UTF_8);
  return bytes.map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}

function issueToken_(userId) {
  const raw = 'v2_'+(Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  const now = new Date();
  const expires = new Date(now.getTime() + TOKEN_TTL_HOURS * 3600000);
  appendObj_(SHEETS.TOKENS, {
    tokenHash: sha256Hex_(raw),
    userId,
    expiresAt: expires.toISOString(),
    createdAt: now.toISOString(),
  });
  return raw;
}

function getUserByToken_(token) {
  if (!String(token||'').startsWith('v2_')) return null;
  const hash = sha256Hex_(String(token));
  const now = Date.now();
  const rec = readTable_(SHEETS.TOKENS).find(t => t.tokenHash === hash);
  if (!rec || !(new Date(rec.expiresAt).getTime()>now)) return null;
  const user=readTable_(SHEETS.USERS).find(u => u.userId === rec.userId);
  return user && user.emailVerifiedAt ? {...user,_authAt:rec.createdAt} : null;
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
  if (/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$/.test(v) && v.length <= MAX_AVATAR_LEN) return v;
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
  return day_(date || new Date()).slice(0,7);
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
  const now = opts.createdAt ? new Date(opts.createdAt) : new Date();
  const source = String(opts.source || 'highlighter').toLowerCase();
  if (opts.attempt) {
    const old = readTable_(SHEETS.SCORES).find(e=>e.userId===opts.userId &&
      (e.attempt===opts.attempt || (!e.attempt && e.source===source && String(e.sessionCode)===String(opts.sessionCode) &&
        /^(Session |Quick Hits )/.test(e.note))));
    if (old) return {event:old, unlocked:[]};
  }

  const event = {
    topics: JSON.stringify(opts.topics || {}),
    attempt: opts.attempt || '', wrong: opts.wrong || '', recall: Number(opts.recall || 0),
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
  requestCache_.history=null;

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
  if(body.navigationOnly) return {ok:true,user:member_(user),achievements:honors_(user).achievements};
  return {
    ok: true,
    user: member_(user),
    achievements: honors_(user).achievements,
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
  [patch.firstName,patch.lastName,patch.displayName].filter(Boolean).forEach(checkName_);
  if (body.title !== undefined) {
    if (body.title && !honors_(user).titles.includes(body.title)) throw Error('Title unavailable.');
    patch.title = body.title;
  }
  updateRow_(SHEETS.USERS, user._row, patch);
  const updated = Object.assign({}, user, patch);
  return {
    ok: true,
    user: member_(updated),
    achievements: honors_(user).achievements,
    summary: buildUserSummary_(user.userId),
  };
}

function handleListUsers_(body) {
  return {ok:true,users:readTable_(SHEETS.USERS).map(u=>publicUser_(u,false))};
}

function handleFinalizeSession_(body) {
  const s = assertHostAccess_(body);
  if (!s) throw new Error('Session code and key required.');
  if (s.awarded === 'Yes') throw new Error('Points for this session have already been awarded.');

  const source = String(s.mode || 'highlighter').toLowerCase() === 'test' ? 'test' : 'highlighter';
  const totalQ = Number(s.questions || 50);
  if(s.status==='running' && remainingSeconds_(s)>0){
    const pending=readTable_(SHEETS.PARTICIPANTS).some(p=>p.code===s.code && p.score==='');
    if(pending) throw Error('Stop the session and wait for final scores.');
  }
  const parts = readTable_(SHEETS.PARTICIPANTS)
    .filter(p => String(p.code) === String(s.code) && p.score !== '')
    .sort(rankCompare_);

  if(!parts.length) throw Error('Wait for submitted scores before awarding points.');
  const awardedList = [];
  const skipped = [];
  parts.forEach((p, idx) => {
    const uid = String(p.userId || '');
    if (!uid) { skipped.push(String(p.name)); return; }
    if (awardedList.some(x=>x.userId===uid)) return;
    const top3 = idx < 3;
    const correct = Number(p.score);
    const res = source === 'test'
      ? scoreTest_(correct, totalQ, top3)
      : scoreHighlighter_(correct, totalQ, top3);
    recordScoreEvent_({
      userId: uid,
      source,
      sessionCode: s.code, attempt: 'session:'+s.code+':'+s.createdAt,
      wrong: String(p.wrong || ''), recall:p.recall, topics:sessionTopics_(p),
      correct,
      total: totalQ,
      top3,
      points: res.points,
      note: 'Session ' + s.code + ' (' + source + ')' + (top3 ? ' · Top 3 +1' : ''),
    });
    awardedList.push({ name: p.name, userId: uid, score: correct, total: totalQ, top3, points: res.points });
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
  const hex=Utilities.getUuid().replace(/-/g,'');
  return Array.from({length:6},(_,i)=>chars[parseInt(hex.slice(i*2,i*2+2),16)%chars.length]).join('');
}

function handleCreateSession_(body) {
  if(!isStaff_(requireUser_(body.authToken))) throw Error('Host access required.');
  const mode = String(body.mode || 'highlighter').toLowerCase() === 'test' ? 'test' : 'highlighter';
  let code = randomCode_();
  while(findSession_(code)) code = randomCode_();
  const key = 'staff:'+Utilities.getUuid();
  const set = parseInt(Utilities.getUuid().slice(0,8),16);
  appendObj_(SHEETS.SESSIONS, {
    code, key, set, focus: JSON.stringify(focus_()),
    status: 'waiting',
    minutes: Number(body.minutes || 45),
    questions: 50,
    mode,
    startedAt: '',
    elapsedBefore: 0,
    awarded: 'No',
    createdAt: new Date().toISOString(),
  });
  return { ok: true, code, key, mode };
}

function handleJoinSession_(body) {
  const props=PropertiesService.getScriptProperties(), now=Date.now();
  let rate=JSON.parse(props.getProperty('JOIN_FAILURE_RATE')||'{}');
  if(!rate.start || now-rate.start>=60000)rate={start:now,count:0};
  if(rate.count>=60)throw Error('Too many attempts. Try again shortly.');
  const s = findSession_(body.code);
  if (!s) {
    rate.count++;props.setProperty('JOIN_FAILURE_RATE',JSON.stringify(rate));
    throw new Error('Session not found.');
  }
  if (s.status === 'stopped' || s.awarded==='Yes' || (s.status==='running' && remainingSeconds_(s)<=0))
    throw new Error('This session has ended.');
  const user = body.authToken || body.token ? requireUser_(body.authToken || body.token) : null;
  if(body.mode && body.mode!==s.mode) throw Error('Open the correct activity for this session.');
  const name = user ? user.displayName : String(body.name || '').trim();
  checkName_(name);
  if (user && readTable_(SHEETS.PARTICIPANTS).some(p=>p.code===s.code && p.userId===user.userId)) throw Error('Already joined this session.');
  if (!name) throw new Error('Enter your name.');
  const id = 'p_' + Utilities.getUuid();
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
    id, name,
    bundle:s.status==='running'?clientBundle_(s,s.mode!=='test'):[],
    set: displaySeed_(s), focus: JSON.parse(s.focus || '[]'),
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

  if (me.userId && requireUser_(body.authToken).userId!==me.userId) throw Error('Sign in to continue.');
  const patch = {progress: String(body.progress || me.progress).slice(0,64), updatedAt: new Date().toISOString()};
  let saved = false;
  if (body.score !== undefined && body.score !== null && body.score !== '') {
    if (me.score!=='') saved=true;
    else {
      if (s.awarded==='Yes') throw Error('This session is not accepting scores.');
      const graded=gradeSession_(s,body.answers);
      Object.assign(patch,graded,{recall:0});
      saved = true;
    }
  }
  const clockOnly=body.clockOnly===true && body.score==null;
  if (!clockOnly && (patch.score!==undefined || me.progress!==patch.progress)) updateRow_(SHEETS.PARTICIPANTS, me._row, patch);

  const updatedParts = parts;
  const remaining = remainingSeconds_(s);
  const status = (s.status === 'running' && remaining <= 0) ? 'stopped' : String(s.status);
  if (!clockOnly && status === 'stopped' && s.status !== 'stopped') {
    updateRow_(SHEETS.SESSIONS, s._row, { status: 'stopped', elapsedBefore: Number(s.minutes || 45) * 60 });
  }
  return {
    ok: true,
    status,
    ...(status==='running' && (body.bundleReady!==true || Number(body.bundleSize)!==Number(s.questions))
      ?{bundle:clientBundle_(s,s.mode!=='test')}:{}),
    ...(me.score!==''?{myScore:Number(me.score)}:{}),
    ...(s.mode==='test' && me.score!=='' && status==='stopped'?{review:clientBundle_(s,true)}:{}),
    name: String(me.name),
    questions: Number(s.questions || 50),
    minutes: Number(s.minutes || 45),
    remaining,
    saved,
    board: (saved || me.score!=='' || status==='stopped'?updatedParts:[]).map(p => ({ wrong:p.wrong, recall:p.recall, name: String(p.name), score: p.score === '' ? '' : Number(p.score) })),
    joined: updatedParts.length,
    finished: updatedParts.filter(p => p.score !== '').length,
  };
}

function handleLeave_(body) {
  const s = findSession_(body.code);
  if (!s) return { ok: true };
  const p = readTable_(SHEETS.PARTICIPANTS).find(r => String(r.code) === String(s.code) && r.id === body.id);
  if (p?.userId && requireUser_(body.authToken).userId!==p.userId) throw Error('Sign in to continue.');
  if (p && p.score==='' && s.awarded!=='Yes') getSheet_(SHEETS.PARTICIPANTS).deleteRow(p._row);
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
      linked: Boolean(p.userId),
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
  if (s.awarded==='Yes') throw Error('Already finalized.');
  const next = String(body.status || '');
  if(s.status==='stopped' && next!=='stopped') throw Error('Session closed.');
  if(!['running','paused','stopped'].includes(next)) throw Error('Invalid command.');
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
  if(s.awarded==='Yes') throw Error('Session closed.');
  const patch = {};
  if (body.minutes) patch.minutes = Math.max(1, Math.min(1440, Number(body.minutes)));
  if (body.questions && s.status==='waiting' && Number(body.questions)!==Number(s.questions)) {
    const n=Number(body.questions);
    if(!Number.isInteger(n) || n<1 || n> (s.mode==='test'?200:50) || (s.mode!=='test' && n%10)) throw Error('Invalid question count.');
    patch.questions = n;
  }

  updateRow_(SHEETS.SESSIONS, s._row, patch);
  return handleWatch_(body);
}

function handleRename_(body) {
  const s = assertHostAccess_(body);
  checkName_(body.name || '');
  const name = String(body.name || '').trim().slice(0, 40);
  if (!name) throw new Error('Name cannot be empty.');
  const p = readTable_(SHEETS.PARTICIPANTS).find(r => String(r.code) === String(s.code) && r.id === body.id);
  if (!p) throw new Error('Student not found.');
  checkName_(name);
  if (p.userId) throw Error('Account names are fixed.');
  updateRow_(SHEETS.PARTICIPANTS, p._row, { name, updatedAt: new Date().toISOString() });
  return { ok: true, id: p.id, name };
}

function handleRemove_(body) {
  const s = assertHostAccess_(body);
  const p = readTable_(SHEETS.PARTICIPANTS).find(r => String(r.code) === String(s.code) && r.id === body.id);
  if (p && s.awarded!=='Yes') getSheet_(SHEETS.PARTICIPANTS).deleteRow(p._row);
  return { ok: true };
}

// ---------------- DAILY QUICK HITS (V6 COMPATIBLE) ----------------

function pacificNow_() {
  const now = new Date();
  const date = day_(now);
  const hour = Number(Utilities.formatDate(now, PACIFIC_TZ, 'H'));
  return { date, hour, open: hour >= 8 && hour < 24 };
}

function dailyQuestionsForDate_(dateStr) {
  const attempts = readTable_(SHEETS.DAILY);
  const today = attempts.find(r => r.date === dateStr);
  if (today) return JSON.parse(today.questionsJson);

  const sh = getSpreadsheet_().getSheetByName('DailyBank');
  let bank = sh && sh.getLastRow() >= 2
    ? sh.getDataRange().getValues().slice(1).filter(r => r[0] && r[1])
    : [];
  if (bank.length < 5) {
    if (typeof SECURE_DAILY_BANK === 'undefined') {
      throw Error('Private daily bank is not configured.');
    }
    bank = SECURE_DAILY_BANK;
  }

  const key = q => String(q).trim().toLowerCase().replace(/\s+/g, ' ');
  bank = [...new Map(bank.map(row => [key(row[0]), row])).values()];
  if (bank.length < 5) throw Error('Quick Hits needs five unique questions.');

  const lastSeen = new Map();
  attempts.filter(r => r.date < dateStr).forEach(r => {
    JSON.parse(r.questionsJson || '[]').forEach(q => {
      const id = key(q.q);
      if (r.date > (lastSeen.get(id) || '')) lastSeen.set(id, r.date);
    });
  });
  const shuffle = items => {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  };
  const focus = focus_();
  shuffle(bank).sort((a, b) =>
    (lastSeen.get(key(a[0])) || '').localeCompare(lastSeen.get(key(b[0])) || '') ||
    Number(focus.includes(topic_(b[0]))) - Number(focus.includes(topic_(a[0])))
  );
  return bank.slice(0, 5).map(row => ({
    q: String(row[0]),
    o: shuffle([row[1], row[3] || 'Option B', row[4] || 'Option C', row[5] || 'Option D'].map(String)),
    c: String(row[1])
  }));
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
    .filter(r => r.date === dateStr && r.finished === 'Yes' && r.userId)
    .map(r => ({ name: String(r.name) }));
}

function todayAttempt_(body) {
  const user = requireUser_(body.authToken || body.token);
  const {date,open} = pacificNow_();
  if (!open) throw Error('Quick Hits opens at 8 AM Pacific.');
  const rec = readTable_(SHEETS.DAILY).filter(r=>r.userId===user.userId && r.date===date)
    .sort((a,b)=>Number(b.finished==='Yes')-Number(a.finished==='Yes'))[0];
  if (body.id && (!rec || rec.id!==body.id)) throw Error('Attempt not found.');
  return {user,rec,date};
}

function handleDailyStatus_(body) {
  const {date,open} = pacificNow_();
  const people = dailyPeople_(date);
  const rec = open && body.authToken && !body.peopleOnly && todayAttempt_(body).rec;
  return {ok:true,date,open,people,attempt:rec ? formatDailyAttempt_(rec,people) : null};
}

function handleDailyJoin_(body) {
  const {user,rec:existing,date} = todayAttempt_(body);
  if (existing) return formatDailyAttempt_(existing,dailyPeople_(date));
  const name = user.displayName;
  const id = 'qh_' + Utilities.getUuid().slice(0, 12);
  const prior = readTable_(SHEETS.DAILY).find(r=>r.date===date);
  const qs = prior ? JSON.parse(prior.questionsJson) : dailyQuestionsForDate_(date);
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
  const {rec} = todayAttempt_(body);
  if (!rec) throw new Error('Attempt not found.');
  return formatDailyAttempt_(rec, dailyPeople_(rec.date));
}

function handleDailySubmit_(body) {
  const {rec} = todayAttempt_(body);
  if (!rec) throw new Error('Attempt not found.');
  if (rec.finished === 'Yes') return formatDailyAttempt_(rec, dailyPeople_(rec.date));
  const qs = JSON.parse(rec.questionsJson || '[]');
  const answers = Array.isArray(body.answers) ? body.answers : [];
  if (answers.length!==qs.length || !qs.every((q,i)=>q.o.includes(answers[i]))) throw new Error('Answer all five questions.');
  const score = qs.filter((q, i) => answers[i] === q.c).length;
  const wroteCorrection = score === qs.length;

  let eventId = '';
  if (rec.userId) {
    const pts = scoreQuickHits_(score, qs.length, wroteCorrection).points;
    const { event } = recordScoreEvent_({
      userId: rec.userId,
      source: 'quickhits',
      sessionCode: rec.date, attempt:'daily:'+rec.date, topics:dailyTopics_(qs,answers),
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
  const {rec} = todayAttempt_(body);
  if (!rec) throw new Error('Attempt not found.');
  const qs = JSON.parse(rec.questionsJson || '[]');
  const ans = JSON.parse(rec.answersJson || '[]');
  if (rec.finished!=='Yes') throw Error('Submit first.');
  const corr = JSON.parse(rec.correctionsJson || '{}');
  const idx = Number(body.index);
  if (!Number.isInteger(idx) || !qs[idx]) throw new Error('Question not found.');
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
        if(newPts>0) unlockAchievement_(rec.userId,'first_point','quickhits');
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

// ---------------- BRAIN BRAWL TRAINER ----------------

function brawlClassify_(question) {
  const q = String(question || '').toLowerCase();
  const topics = [
    ['Navigation', /map|compass|latitude|longitude|chart|bearing|navigation|orientee|azimuth/],
    ['Health & fitness', /food|body|fitness|aid\b|exercise|blood|health|diet|drug|alcohol|injur|heart|nutri|muscle|poison/],
    ['Leadership', /leader|motivat|team|communicat|decision|management|responsib|ethic/],
    ['Citizenship', /amendment|constitution|government|president|citizen|congress|democra|rights|law\b/],
    ['Cadet skills', /uniform|rank|drill|salute|njrotc|cadet|insignia|flag|march|enlisted/],
    ['History', /war\b|battle|history|historical|\b(17|18|19)\d\d\b/],
    ['Science', /space|orbit|atmospher|earth|ocean|weather|wind|pressure|physics|aircraft/],
    ['Naval operations', /naval|navy|ship|sea\b|marine|sail|fleet|military|submarine/]
  ];
  const hit = topics.find(t => t[1].test(q));
  return hit ? hit[0] : 'General studies';
}

function handleBrawlQuestions_(body) {
  requireUser_(body.authToken || body.token);
  if (typeof SECURE_QUESTION_BANK === 'undefined' || !Array.isArray(SECURE_QUESTION_BANK) || !SECURE_QUESTION_BANK.length) {
    throw Error('Private question bank is not configured.');
  }
  const rawCount = Number(body.count);
  const count = Number.isFinite(rawCount) ? Math.max(5, Math.min(50, Math.round(rawCount))) : 15;
  const topics = Array.isArray(body.topics) ? body.topics.map(t => String(t || '').trim()).filter(Boolean) : [];
  let pool = SECURE_QUESTION_BANK.map(row => ({
    q: String(row[0] || '').trim(),
    a: String(row[1] || '').trim(),
    category: brawlClassify_(row[0]),
    source: String(row[2] || '').trim(),
    w: Array.isArray(row[3]) ? row[3].map(x => String(x || '').trim()).filter(Boolean) : [],
  })).filter(item => item.q && item.a);

  if (topics.length) {
    const allowed = new Set(topics);
    const filtered = pool.filter(item => allowed.has(item.category));
    if (filtered.length >= 5) pool = filtered;
  }

  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const availableTopics = Array.from(new Set(SECURE_QUESTION_BANK.map(row => brawlClassify_(row[0])))).sort();
  return {
    ok: true,
    totalAvailable: pool.length,
    topics: availableTopics,
    questions: pool.slice(0, count),
  };
}
