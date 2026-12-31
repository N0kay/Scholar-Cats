(() => {
  'use strict';

  const DIFFICULTIES = [
    {
      level: 1,
      name: 'Recruit',
      botAcc: 0.42,
      buzzMin: 0.86,
      buzzMax: 1.08,
      botAnswerDelay: 2400,
      desc: 'Level 1 · Bots wait near the end of the question and answer ~42% right. Great for warming up on the mic.'
    },
    {
      level: 2,
      name: 'Seaman',
      botAcc: 0.56,
      buzzMin: 0.72,
      buzzMax: 0.98,
      botAnswerDelay: 1900,
      desc: 'Level 2 · Bots buzz in the final quarter and answer ~56% right. Steady club practice pace.'
    },
    {
      level: 3,
      name: 'Petty Officer',
      botAcc: 0.69,
      buzzMin: 0.58,
      buzzMax: 0.88,
      botAnswerDelay: 1450,
      desc: 'Level 3 · Balanced local meet. Bots catch ~69% of toss-ups and start anticipating clues mid-read.'
    },
    {
      level: 4,
      name: 'Ensign',
      botAcc: 0.81,
      buzzMin: 0.44,
      buzzMax: 0.76,
      botAnswerDelay: 1100,
      desc: 'Level 4 · Area qualifier speed. Bots buzz early and hit ~81% accuracy—hesitation loses points.'
    },
    {
      level: 5,
      name: 'Admiral',
      botAcc: 0.90,
      buzzMin: 0.30,
      buzzMax: 0.62,
      botAnswerDelay: 750,
      desc: 'Level 5 · Nationals Finals. Sharp early buzzes (~30–60% in) and ~90% recall. One neg can swing the match.'
    },
    {
      level: 6,
      name: 'Troy',
      botAcc: 0.98,
      buzzMin: 0.05,
      buzzMax: 0.14,
      maxBuzzWords: 3,
      botAnswerDelay: 450,
      desc: 'Level 6 · Troy mode. 98% accuracy and they buzz within the first 3 words. Good luck.'
    }
  ];

  const BOT_ARCHETYPES = [
    { id: 'bot1', name: 'Cadet Reyes', role: 'Sprinter · Early Buzzer', buzzShift: -0.14, accShift: -0.06 },
    { id: 'bot2', name: 'Cadet Vance', role: 'Anchor · Balanced', buzzShift: 0.0, accShift: 0.0 },
    { id: 'bot3', name: 'Cadet Mercer', role: 'Sniper · Late Closer', buzzShift: 0.12, accShift: 0.08 }
  ];

  const STOP_WORDS = new Set([
    'the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'for', 'by', 'with', 'from',
    'is', 'are', 'was', 'were', 'be', 'it', 'its', 'that', 'this', 'and', 'or',
    'as', 'uh', 'um', 'er', 'like', 'well', 'so', 'think', 'guess', 'answer', 'my', 'i'
  ]);

  const NUMBER_WORDS = {
    zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5',
    six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
    eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15',
    sixteen: '16', seventeen: '17', eighteen: '18', nineteen: '19', twenty: '20',
    thirty: '30', forty: '40', fifty: '50', sixty: '60', seventy: '70',
    eighty: '80', ninety: '90', hundred: '100',
    first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th',
    sixth: '6th', seventh: '7th', eighth: '8th', ninth: '9th', tenth: '10th'
  };

  const POST_READ_WINDOW_MS = 5000;
  const TOSS_MS = 5000;
  const BONUS_MS = 15000;
  const DIAL_CIRCUMFERENCE = 2 * Math.PI * 46;

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const synth = window.speechSynthesis || null;

  // DOM refs
  const $ = id => document.getElementById(id);
  const authGate = $('bb-auth-gate');
  const setupSec = $('bb-setup');
  const arenaSec = $('bb-arena');
  const summarySec = $('bb-summary');

  // State
  let selectedDiff = 3;
  let availableTopics = [];
  let selectedTopics = new Set();
  let muted = false;
  let paused = false;
  let round = 0;
  let matchActive = false;

  let questions = [];
  let qIndex = -1;
  let currentQ = null;
  let phase = 'idle'; // idle | reading | open | human_answering | bot_answering | resolved
  let players = [];
  let lockedOut = new Set();
  let reviewLog = [];
  let stats = { correct: 0, wrong: 0, bonuses: 0, buzzTimes: [] };

  let readStartAt = 0;
  let estimatedReadMs = 6000;
  let readProgress = 0; // 0..1
  let readTickTimer = null;
  let openTimer = null;
  let botTimers = [];
  let answerTimer = null;
  let nextAutoTimer = null;
  let clockRaf = null;
  let dialTotalMs = 5000;
  let dialDeadline = 0;

  // Speech recognition state
  let activeRec = null;
  let activeTranscript = '';
  let micAvailable = Boolean(SpeechRec);
  let handsFree = false;
  let bonuses = [];
  let bonus = null;
  let resumeWord = 0;
  let wakeLock = null;
  let cancelVoice = null;

  // ---------------- HELPERS ----------------

  function el(tag, text, cls) {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function randBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function getDiffObj() {
    return DIFFICULTIES.find(d => d.level === selectedDiff) || DIFFICULTIES[2];
  }

  function showSection(which) {
    authGate.hidden = which !== 'auth';
    setupSec.hidden = which !== 'setup';
    arenaSec.hidden = which !== 'arena';
    summarySec.hidden = which !== 'summary';
  }

  function clearTimers() {
    clearInterval(readTickTimer); readTickTimer = null;
    clearTimeout(openTimer); openTimer = null;
    clearInterval(answerTimer); answerTimer = null;
    clearTimeout(nextAutoTimer); nextAutoTimer = null;
    botTimers.forEach(id => clearTimeout(id));
    botTimers = [];
    cancelAnimationFrame(clockRaf); clockRaf = null;
  }

  function stopSpeaking() {
    cancelVoice?.();
    if (synth) {
      try { synth.cancel(); } catch (_) {}
    }
    const av = document.querySelector('.bb-mod-avatar');
    if (av) av.classList.remove('is-speaking');
  }

  function stopRecognition() {
    if (activeRec) {
      const r = activeRec;
      activeRec = null;
      r.onresult = null;
      r.onerror = null;
      r.onend = null;
      r.onspeechstart = null;
      r.onspeechend = null;
      try { r.abort ? r.abort() : r.stop(); } catch (_) {}
    }
  }

  // ---------------- TRADITIONAL CIRCULAR DIAL ----------------

  function buildDialTicks() {
    const g = $('bb-dial-ticks');
    if (!g) return;
    g.replaceChildren();
    for (let i = 0; i < 12; i++) {
      const angle = (i * 30) * Math.PI / 180;
      const major = i % 3 === 0;
      const r1 = major ? 42 : 45;
      const r2 = 50;
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', String(60 + Math.sin(angle) * r1));
      line.setAttribute('y1', String(60 - Math.cos(angle) * r1));
      line.setAttribute('x2', String(60 + Math.sin(angle) * r2));
      line.setAttribute('y2', String(60 - Math.cos(angle) * r2));
      line.setAttribute('class', major ? 'bb-dial-tick major' : 'bb-dial-tick');
      g.appendChild(line);
    }
    const prog = $('bb-dial-progress');
    if (prog) {
      prog.style.strokeDasharray = String(DIAL_CIRCUMFERENCE);
      prog.style.strokeDashoffset = '0';
    }
  }

  function setDial(fractionRemaining, labelText, stateClass) {
    const f = clamp(fractionRemaining, 0, 1);
    const prog = $('bb-dial-progress');
    const hand = $('bb-dial-hand');
    const num = $('bb-clock-num');
    const wrap = document.querySelector('.bb-clock-wrap');
    if (prog) prog.style.strokeDashoffset = String(DIAL_CIRCUMFERENCE * (1 - f));
    if (hand) {
      const deg = (1 - f) * 360;
      hand.style.transform = `rotate(${deg}deg)`;
    }
    if (num) num.textContent = labelText;
    if (wrap) {
      wrap.classList.toggle('is-paused', stateClass === 'paused');
      wrap.classList.toggle('is-urgent', stateClass === 'urgent');
    }
  }

  function startDialCountdown(ms) {
    dialTotalMs = Math.max(500, ms);
    dialDeadline = performance.now() + dialTotalMs;
    cancelAnimationFrame(clockRaf);
    const step = () => {
      if (paused) return;
      const rem = Math.max(0, dialDeadline - performance.now());
      const frac = rem / dialTotalMs;
      const secs = (rem / 1000).toFixed(rem < 2000 ? 1 : 0) + 's';
      setDial(frac, secs, rem <= 1500 ? 'urgent' : '');
      if (rem > 0) clockRaf = requestAnimationFrame(step);
    };
    clockRaf = requestAnimationFrame(step);
  }

  // ---------------- SPEECH SYNTHESIS (MODERATOR) ----------------

  function populateVoices() {
    const sel = $('bb-voice');
    if (!sel || !synth) return;
    const prev = sel.dataset.choice;
    sel.onchange = () => sel.dataset.choice = sel.value;
    const voices = synth.getVoices().filter(v => /^en/i.test(v.lang));
    sel.replaceChildren();
    if (!voices.length) {
      sel.append(el('option', 'Default system voice'));
      return;
    }
    // Prefer enhanced system voices when installed, preserving explicit choices.
    function quality(v) {
      const enhanced = /natural|enhanced|premium|neural|siri/i.test(v.name);
      return (enhanced ? 20 : 0) + (v.lang === 'en-US' ? 4 : 0) + (v.default ? 2 : 0) + (v.localService === false ? 1 : 0);
    }
    voices.sort((a, b) => quality(b) - quality(a));
    voices.forEach((v, i) => {
      const opt = el('option', `${v.name} (${v.lang})`);
      opt.value = v.name;
      if (prev ? v.name === prev : i === 0) opt.selected = true;
      sel.append(opt);
    });
  }

  function getSelectedVoice() {
    if (!synth) return null;
    const name = $('bb-voice')?.value;
    const voices = synth.getVoices();
    return voices.find(v => v.name === name) || voices.find(v => /^en/i.test(v.lang)) || null;
  }

  // A delayed utterance must never advance a different question.
  function thisRound(callback) {
    const startedIn = round;
    return () => {
      if (startedIn === round) callback();
    };
  }

  function speakText(text, opts = {}) {
    return new Promise(resolve => {
      const startedIn = round;
      stopSpeaking();
      const av = document.querySelector('.bb-mod-avatar');
      if (muted || !synth || !text) {
        if (opts.onEndFallback) resolve(opts.onEndFallback());
        else resolve();
        return;
      }
      const u = new SpeechSynthesisUtterance(text);
      const voice = getSelectedVoice();
      if (voice) u.voice = voice;
      u.rate = opts.rate || Number($('bb-speed')?.value || 1.0);
      u.lang = voice?.lang || 'en-US';
      u.rate *= 0.96;
      u.pitch = 1.0;

      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        if (cancelVoice === done) cancelVoice = null;
        if (startedIn === round && av) av.classList.remove('is-speaking');
        clearTimeout(timeout);
        resolve();
      };

      cancelVoice = done;
      u.onstart = () => { if (av) av.classList.add('is-speaking'); };
      u.onboundary = ev => { if (!finished && startedIn === round && opts.onBoundary) opts.onBoundary(ev); };
      u.onend = done;
      u.onerror = () => {
        if (startedIn === round && !finished) {
          opts.onFailure?.();
          if (handsFree) disableHands('Moderator voice unavailable. Use the screen to play.');
        }
        done();
      };

      // Safety fallback in case speechSynthesis stalls in some browsers
      const maxWait = Math.max(2500, text.length * 110 / u.rate + 2500);
      const timeout = setTimeout(() => {
        u.onerror();
        synth.cancel();
      }, maxWait);

      try {
        synth.speak(u);
      } catch (_) {
        u.onerror();
      }
    });
  }

  // ---------------- FUZZY ANSWER GRADING (WIGGLE ROOM) ----------------

  function normalizeText(s) {
    let out = String(s || '').toLowerCase()
      .replace(/['’]s\b/g, '')
      .replace(/[’']/g, '')
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    out = out.split(' ').map(tok => NUMBER_WORDS[tok] || tok).join(' ');
    return out;
  }

  function keyTokens(s) {
    return normalizeText(s)
      .split(' ')
      .filter(t => t && !STOP_WORDS.has(t));
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    const dp = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= n; j++) {
        const tmp = dp[j];
        dp[j] = Math.min(
          dp[j] + 1,
          dp[j - 1] + 1,
          prev + (a[i - 1] === b[j - 1] ? 0 : 1)
        );
        prev = tmp;
      }
    }
    return dp[n];
  }

  function tokensMatch(spokenTok, targetTok) {
    if (spokenTok === targetTok) return true;
    const len = Math.max(spokenTok.length, targetTok.length);
    if (len <= 2) return false;
    if (len >= 5 && (spokenTok.startsWith(targetTok) || targetTok.startsWith(spokenTok))) {
      const diff = Math.abs(spokenTok.length - targetTok.length);
      if (diff <= 3) return true;
    }
    const maxDist = len <= 5 ? 1 : len <= 9 ? 2 : 3;
    return levenshtein(spokenTok, targetTok) <= maxDist;
  }

  function gradeSpokenAnswer(spokenRaw, targetRaw) {
    const spokenNorm = normalizeText(spokenRaw);
    const targetNorm = normalizeText(targetRaw);
    if (!spokenNorm || !targetNorm) return false;
    if (spokenNorm === targetNorm) return true;

    // Dates, ranks and quantities must not pass on a near spelling match.
    const numbers = text => text.match(/\d+/g)?.join('|') || '';
    if (numbers(targetNorm) && numbers(targetNorm) !== numbers(spokenNorm)) return false;

    // Exact substring match for concise target answers inside a longer sentence
    if (targetNorm.length >= 3 && (` ${spokenNorm} `).includes(` ${targetNorm} `)) return true;

    const sToks = keyTokens(spokenRaw);
    const tToks = keyTokens(targetRaw);
    if (!tToks.length) return spokenNorm.includes(targetNorm);
    if (!sToks.length) return false;

    // Acronym check (e.g., "united states navy" <-> "usn")
    if (tToks.length >= 2) {
      const tInit = tToks.map(t => t[0]).join('');
      const sFlat = sToks.join('');
      if (sFlat === tInit || sToks.includes(tInit)) return true;
    }
    if (sToks.length >= 2) {
      const sInit = sToks.map(t => t[0]).join('');
      const tFlat = tToks.join('');
      if (tFlat === sInit) return true;
    }

    // Token recall with wiggle room
    let hits = 0;
    for (const tt of tToks) {
      if (sToks.some(st => tokensMatch(st, tt))) hits++;
    }
    const ratio = hits / tToks.length;
    if (tToks.length <= 2) return hits === tToks.length;
    return ratio >= 0.65;
  }

  // ---------------- SETUP UI ----------------

  function renderDifficultyButtons() {
    const grid = $('bb-diff-grid');
    grid.replaceChildren();
    DIFFICULTIES.forEach(d => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bb-diff-btn' + (d.level === 6 ? ' is-troy' : '');
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(d.level === selectedDiff));
      btn.append(el('strong', String(d.level)), el('span', d.name));
      btn.onclick = () => {
        selectedDiff = d.level;
        renderDifficultyButtons();
      };
      grid.append(btn);
    });
    $('bb-diff-desc').textContent = getDiffObj().desc;
  }

  function renderTopics() {
    const wrap = $('bb-topics');
    if (!availableTopics.length) return;
    wrap.replaceChildren();
    availableTopics.forEach(topic => {
      const label = el('label', undefined, 'bb-topic-chip');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = topic;
      cb.checked = selectedTopics.has(topic);
      cb.onchange = () => {
        if (cb.checked) selectedTopics.add(topic);
        else selectedTopics.delete(topic);
      };
      label.append(cb, el('span', topic));
      wrap.append(label);
    });
  }

  function updateMicBadge() {
    const badge = $('bb-mic-badge');
    if (SpeechRec) {
      badge.textContent = 'Voice Recognition Ready';
      badge.className = 'bb-badge is-good';
    } else {
      badge.textContent = 'Typed Fallback (No Speech API)';
      badge.className = 'bb-badge is-warn';
      $('bb-mic-note').textContent = 'This browser does not support live microphone recognition (try Chrome or Edge). You can still play with the 5-second typed fallback.';
    }
  }

  async function testMicrophone() {
    const out = $('bb-mic-test-out');
    if (!SpeechRec) {
      out.textContent = 'Speech recognition is not supported in this browser. Try Chrome, Edge, or Safari.';
      return;
    }
    let rec;
    try { rec = new SpeechRec(); } catch {
      out.textContent = 'Microphone unavailable. You can type your answers.';
      return;
    }
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    out.textContent = 'Listening… say something like "Honor, Courage, Commitment".';
    const kill = setTimeout(() => { try { rec.stop(); } catch (_) {} }, 5000);
    rec.onresult = ev => {
      const text = Array.from(ev.results).map(r => r[0].transcript).join(' ');
      out.textContent = `Heard: "${text}"`;
    };
    rec.onerror = ev => {
      clearTimeout(kill);
      out.textContent = `Mic issue: ${ev.error}. Check browser microphone permissions.`;
    };
    rec.onend = () => clearTimeout(kill);
    try { rec.start(); } catch (e) { out.textContent = e.message; }
  }

  // ---------------- PLAYERS / SCOREBOARD ----------------

  function initPlayers() {
    const me = window.SC?.getUser?.();
    const myName = me?.displayName || 'You';
    players = [
      { id: 'human', name: myName, role: 'You · Voice Buzzer', score: 0, isHuman: true, status: 'Ready', bubble: '' },
      ...BOT_ARCHETYPES.map(b => ({ ...b, score: 0, isHuman: false, status: 'Ready', bubble: '' }))
    ];
    renderPlayers();
  }

  function renderPlayers(highlight = {}) {
    const wrap = $('bb-players');
    wrap.replaceChildren();
    players.forEach(p => {
      const card = el('div', undefined, 'bb-player');
      if (p.isHuman) card.classList.add('is-human');
      if (highlight[p.id]) card.classList.add(highlight[p.id]);
      if (lockedOut.has(p.id) && !highlight[p.id]) card.classList.add('is-locked');

      const top = el('div', undefined, 'bb-p-top');
      top.append(el('span', p.name, 'bb-p-name'), el('span', p.role, 'bb-p-role'));
      card.append(top, el('div', String(p.score), 'bb-p-score'), el('div', p.status, 'bb-p-status'));
      if (p.bubble) card.append(el('div', p.bubble, 'bb-p-bubble'));
      wrap.append(card);
    });
  }

  function setVerdict(text, kind) {
    const v = $('bb-verdict');
    v.hidden = !text;
    v.textContent = text || '';
    v.className = 'bb-verdict' + (kind ? ` is-${kind}` : '');
  }

  // ---------------- FETCH & MATCH START ----------------

  async function startMatch() {
    const errEl = $('bb-setup-error');
    errEl.hidden = true;
    stopSpeaking();
    const token = window.SC?.getToken?.();
    if (!token) {
      showSection('auth');
      return;
    }

    const startBtn = $('bb-start');
    if (startBtn.disabled) return;
    showSection('setup');
    startBtn.disabled = true;
    startBtn.textContent = 'Loading bank…';

    try {
      // Ask before the first clue, so the permission dialog cannot cost a turn.
      if ($('bb-hands').checked && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({audio: true});
          stream.getTracks().forEach(track => track.stop());
        } catch {
          throw Error('Allow microphone access for hands-free play, or turn it off to use the on-screen buzzer.');
        }
      }
      const count = Number($('bb-count').value) || 15;
      const res = await window.SC.api({
        action: 'brawl.questions',
        authToken: token,
        count: count * 2,
        topics: Array.from(selectedTopics)
      });
      if (!res.questions || !res.questions.length) {
        throw new Error('No questions returned from the backend.');
      }
      if (Array.isArray(res.topics) && res.topics.length) {
        availableTopics = res.topics;
        renderTopics();
      }
      const pairs = Math.min(count, Math.floor(res.questions.length / 2));
      if (!pairs) throw Error('Choose more topics for a toss-up and a bonus.');
      questions = res.questions.slice(0, pairs);
      bonuses = res.questions.slice(pairs, pairs * 2);
      qIndex = -1;
      reviewLog = [];
      stats = { correct: 0, wrong: 0, bonuses: 0, buzzTimes: [] };
      paused = false;
      micAvailable = Boolean(SpeechRec);
      matchActive = true;
      $('bb-diff-pill').textContent = `Lvl ${selectedDiff} · ${getDiffObj().name}`;
      initPlayers();
      showSection('arena');
      handsFree = $('bb-hands').checked;
      $('bb-hands-status').hidden = !handsFree;
      $('bb-hands-status').classList.remove('is-warning');
      $('bb-hands-status').textContent = 'Hands-free · Say “Buzz” and answer after “Go”';
      if (handsFree) {
        muted = false;
        $('bb-mute').textContent = 'Voice On';
        $('bb-mute').setAttribute('aria-pressed', 'false');
        keepAwake();
      }
      nextQuestion();
    } catch (e) {
      if (/sign in/i.test(e.message)) showSection('auth');
      errEl.textContent = e.message || 'Could not start Brain Brawl.';
      errEl.hidden = false;
    } finally {
      startBtn.disabled = false;
      startBtn.textContent = 'Start Match';
    }
  }

  // ---------------- QUESTION LOOP ----------------

  function nextQuestion() {
    round++;
    paused = false;
    $('bb-pause').textContent = 'Pause';
    $('bb-pause').disabled = false;
    clearTimers();
    stopSpeaking();
    stopRecognition();
    if (!matchActive) return;

    qIndex++;
    if (qIndex >= questions.length) {
      finishMatch();
      return;
    }

    currentQ = questions[qIndex];
    bonus = null;
    lockedOut.clear();
    players.forEach(p => { p.status = 'Listening…'; p.bubble = ''; });
    renderPlayers();

    $('bb-qnum').textContent = `Q ${qIndex + 1} / ${questions.length}`;
    $('bb-cat').textContent = currentQ.category || 'General studies';
    $('bb-answer-box').hidden = true;
    $('bb-next').hidden = true;
    $('bb-buzz').disabled = false;
    setVerdict('');
    $('bb-read-fill').style.width = '0%';
    setDial(1, 'LIVE', '');

    readClue(0);
  }

  function readClue(offset) {
    const words = currentQ.q.trim().split(/\s+/);
    const remaining = words.slice(offset);
    const speed = Number($('bb-speed').value);
    const duration = Math.max(900, remaining.length * 1000 / (2.7 * speed));
    let audioOnly = $('bb-audio-only').checked && synth && !muted;
    const display = $('bb-question-text');
    const started = performance.now();
    if (!offset) readStartAt = started;
    estimatedReadMs = duration * words.length / remaining.length;
    phase = 'reading';
    readProgress = offset / words.length;
    $('bb-phase').textContent = offset ? 'Continuing toss-up…' : 'Reading toss-up…';
    $('bb-buzz').disabled = lockedOut.has('human');
    $('bb-pause').disabled = lockedOut.size > 0;
    function reveal(count) {
      resumeWord = Math.min(words.length, offset + count);
      readProgress = resumeWord / words.length;
      $('bb-read-fill').style.width = readProgress * 100 + '%';
      display.textContent = audioOnly && !muted ? 'Listen for the clue' : words.slice(0, resumeWord).join(' ');
    }
    reveal(1);
    if (!lockedOut.has('human') && handsFree) listen('buzz');
    scheduleBotBuzzes();
    let synced = false;
    readTickTimer = setInterval(() => {
      if (!synced) reveal(1 + Math.floor((performance.now() - started) * remaining.length / duration));
    }, 90);
    const line = remaining.join(' ');
    speakText(line, {
      rate: speed,
      onBoundary: event => {
        if (typeof event.charIndex !== 'number' || phase !== 'reading') return;
        synced = true;
        reveal(line.slice(0, event.charIndex + 1).trim().split(/\s+/).length);
      },
      onFailure: () => { audioOnly = false; },
      onEndFallback: () => new Promise(resolve => setTimeout(resolve, duration))
    }).then(thisRound(() => {
      if (phase !== 'reading') return;
      reveal(remaining.length);
      enterOpenWindow();
    }));
  }

  function scheduleBotBuzzes() {
    botTimers.forEach(id => clearTimeout(id));
    botTimers = [];
    const d = getDiffObj();
    const totalWords = Math.max(1, (currentQ?.q || '').trim().split(/\s+/).length);

    BOT_ARCHETYPES.forEach(arch => {
      if (lockedOut.has(arch.id)) return;
      let targetFrac;
      if (d.maxBuzzWords) {
        // Troy mode: buzz within the first ~1–3 words of the question
        const wordOffset = arch.buzzShift < 0 ? 1.2 : arch.buzzShift > 0 ? 2.8 : 2.0;
        const targetWords = clamp(randBetween(wordOffset - 0.4, wordOffset + 0.4), 1, d.maxBuzzWords);
        targetFrac = clamp(targetWords / totalWords, 0.02, 0.9);
      } else {
        const fracMin = clamp(d.buzzMin + arch.buzzShift, 0.22, 1.0);
        const fracMax = clamp(d.buzzMax + arch.buzzShift, fracMin + 0.08, 1.35);
        targetFrac = randBetween(fracMin, fracMax);
      }
      const elapsedFrac = readProgress;
      const remainingFrac = targetFrac - elapsedFrac;
      const delayMs = remainingFrac <= 0
        ? randBetween(180, 420)
        : Math.max(d.maxBuzzWords ? 260 : 450, remainingFrac * estimatedReadMs);

      // Troy never holds back; lower levels occasionally pass
      const passChance = d.maxBuzzWords ? 0 : Math.max(0.05, 0.35 - d.level * 0.05);
      if (Math.random() < passChance) return;

      const t = setTimeout(() => {
        if (paused || (phase !== 'reading' && phase !== 'open') || lockedOut.has(arch.id)) return;
        botBuzz(arch.id);
      }, delayMs);
      botTimers.push(t);
    });
  }

  function enterOpenWindow() {
    clearInterval(readTickTimer);
    readTickTimer = null;
    phase = 'open';
    if (lockedOut.has('human')) $('bb-buzz').disabled = true;
    $('bb-phase').textContent = 'Buzzer open — 5 seconds!';
    startDialCountdown(POST_READ_WINDOW_MS);

    openTimer = setTimeout(() => {
      if (phase !== 'open') return;
      resolveDeadQuestion('No one buzzed in time!');
    }, POST_READ_WINDOW_MS);
  }

  // ---------------- HUMAN BUZZ & VOICE ANSWER ----------------

  async function keepAwake() {
    if (!navigator.wakeLock || document.hidden || wakeLock || !handsFree || !matchActive || paused) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!matchActive || paused || !handsFree || wakeLock) return lock.release();
      wakeLock = lock;
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    } catch { /* Screen lock support varies by device. */ }
  }

  function releaseScreen() {
    wakeLock?.release().catch(() => {});
    wakeLock = null;
  }

  function disableHands(message) {
    handsFree = false;
    releaseScreen();
    $('bb-hands-status').hidden = false;
    $('bb-hands-status').textContent = message;
    $('bb-hands-status').classList.add('is-warning');
  }

  function keyboardAnswer() {
    stopRecognition();
    micAvailable = false;
    if (handsFree) disableHands('Microphone unavailable. Tap Buzz and type to continue.');
    $('bb-fallback-wrap').hidden = false;
    $('bb-done-speaking').hidden = true;
    $('bb-listen-status').textContent = 'Type your answer below.';
    $('bb-fallback-input').value = activeTranscript;
    $('bb-fallback-input').focus();
  }

  function listen(mode) {
    stopRecognition();
    const buzzing = mode === 'buzz';
    function failed() {
      stopRecognition();
      if (buzzing) disableHands('Voice buzzer unavailable. Tap Buzz or press Space.');
      else keyboardAnswer();
    }
    if (!SpeechRec || !micAvailable) return failed();
    let rec;
    try { rec = new SpeechRec(); } catch { return failed(); }
    activeRec = rec;
    rec.lang = 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = event => {
      if (rec !== activeRec) return;
      const results = Array.from(event.results, r => r[0].transcript.trim());
      if (buzzing) {
        const heard = results.at(-1);
        if (/^(buzz|buz|buzz in|buzzer)[.!?]*$/i.test(heard)) humanBuzz();
        return;
      }
      const heard = results.join(' ').trim();
      activeTranscript = heard;
      $('bb-transcript').textContent = heard;
    };
    rec.onerror = event => {
      if (event.error !== 'no-speech' && event.error !== 'aborted') failed();
    };
    rec.onend = () => {
      if (rec !== activeRec) return;
      if (!buzzing && activeTranscript) return;
      try { rec.start(); } catch { failed(); }
    };
    try { rec.start(); } catch { failed(); }
  }

  function humanBuzz() {
    if (paused || lockedOut.has('human') || !['reading', 'open'].includes(phase)) return;
    stats.buzzTimes.push(Math.round(performance.now() - readStartAt));
    claim(players.find(p => p.isHuman));
    beginAnswer();
  }

  function claim(player) {
    round++;
    clearTimers();
    stopRecognition();
    stopSpeaking();
    phase = 'claimed';
    $('bb-buzz').disabled = true;
    $('bb-pause').disabled = true;
    player.status = 'Answering…';
    $('bb-phase').textContent = player.isHuman ? 'Your turn' : player.name + ' buzzed in';
    renderPlayers({ [player.id]: 'is-buzzed' });
  }

  async function beginAnswer() {
    const turn = round;
    if (handsFree) await speakText('Go.');
    if (turn !== round) return;
    phase = 'human_answering';
    const limit = bonus ? BONUS_MS : TOSS_MS;
    $('bb-answer-box').hidden = false;
    $('bb-transcript').textContent = '';
    $('bb-listen-status').textContent = 'Listening for your answer';
    $('bb-phase').textContent = bonus ? 'Bonus · 15 seconds' : 'Toss-up · 5 seconds';
    $('bb-fallback-input').value = '';
    $('bb-fallback-wrap').hidden = true;
    $('bb-done-speaking').hidden = false;
    activeTranscript = '';
    startDialCountdown(limit);
    answerTimer = setTimeout(submitHumanAnswer, limit);
    if (micAvailable) listen('answer');
    else keyboardAnswer();
  }

  function submitHumanAnswer() {
    if (phase !== 'human_answering') return;
    const answer = (micAvailable ? activeTranscript : $('bb-fallback-input').value).trim();
    clearTimers();
    stopRecognition();
    $('bb-answer-box').hidden = true;
    const human = players.find(p => p.isHuman);
    human.bubble = answer || 'Time expired';
    const correct = gradeSpokenAnswer(answer, (bonus || currentQ).a);
    if (bonus) return scoreBonus(human, correct);
    if (correct) {
      stats.correct++;
      human.score += 10;
      human.status = '+10 · Correct';
      resolveAnsweredCorrect(human, 'Correct! ' + currentQ.a + ' (+10)');
    } else {
      stats.wrong++;
      miss(human);
    }
  }

  function botBuzz(botId) {
    const bot = players.find(p => p.id === botId);
    const arch = BOT_ARCHETYPES.find(b => b.id === botId);
    if (!bot || !arch) return;

    claim(bot);
    phase = 'bot_answering';
    startDialCountdown(getDiffObj().botAnswerDelay);

    const think = setTimeout(() => {
      if (paused || phase !== 'bot_answering') return;
      const d = getDiffObj();
      const hitChance = d.level === 6
        ? clamp(d.botAcc + arch.accShift * 0.15, 0.97, 0.99)
        : clamp(d.botAcc + arch.accShift, 0.18, 0.96);
      const isRight = Math.random() < hitChance;

      if (isRight) {
        bot.score += 10;
        bot.status = '+10 pts · Correct!';
        bot.bubble = `"${currentQ.a}"`;
        resolveAnsweredCorrect(bot, `${bot.name} got it! "${currentQ.a}" (+10 pts)`);
      } else {
        bot.bubble = currentQ.w?.[0] || 'Pass';
        miss(bot);
      }
    }, Math.min(TOSS_MS, getDiffObj().botAnswerDelay));
    botTimers.push(think);
  }

  function miss(player) {
    player.score -= 5;
    player.status = '−5 · Locked out';
    lockedOut.add(player.id);
    phase = 'rebound';
    renderPlayers({ [player.id]: 'is-wrong' });
    const message = player.isHuman ? 'That costs you five points.' : player.name + ' loses five points.';
    setVerdict(message, 'bad');
    speakText(message).then(thisRound(() => {
      if (lockedOut.size === players.length) return resolveDeadQuestion('Everyone missed.');
      if (resumeWord < currentQ.q.trim().split(/\s+/).length) {
        readClue(resumeWord);
      } else {
        scheduleBotBuzzes();
        enterOpenWindow();
      }
    }));
  }

  function resolveAnsweredCorrect(winner, msg) {
    clearTimers();
    phase = 'feedback';
    $('bb-pause').disabled = true;
    $('bb-buzz').disabled = true;
    $('bb-question-text').textContent = currentQ.q;
    $('bb-read-fill').style.width = '100%';
    $('bb-phase').textContent = `${winner.name} scores!`;
    renderPlayers({ [winner.id]: 'is-correct' });
    setVerdict(msg, winner.isHuman ? 'good' : 'warn');
    setDial(0, 'DONE', '');

    reviewLog.push({ q: currentQ.q, a: currentQ.a, winner: winner.name, isHuman: winner.isHuman });
    const result = winner.isHuman ? 'That’s right! Ten points.' : winner.name + ' gets ten points.';
    const rest = currentQ.q.trim().split(/\s+/).slice(resumeWord).join(' ');
    const continuation = rest ? 'To finish the question, ' + rest : '';
    speakText([result, continuation, 'The answer is ' + currentQ.a + '.'].filter(Boolean).join(' '))
      .then(thisRound(() => startBonus(winner)));
  }

  function startBonus(winner) {
    bonus = bonuses[qIndex];
    phase = 'bonus';
    $('bb-phase').textContent = winner.isHuman ? 'Your bonus' : winner.name + ' · Bonus';
    const question = $('bb-question-text');
    const hideText = $('bb-audio-only').checked && synth && !muted;
    question.textContent = hideText ? 'Listen for the bonus' : bonus.q;
    $('bb-cat').textContent = bonus.category || 'Bonus';
    setDial(1, '15s', '');
    setVerdict('Bonus · 5 points · No penalty for a miss', 'good');
    speakText((winner.isHuman ? 'Your bonus. ' : winner.name + ', bonus. ') + bonus.q, {
      onFailure: () => { question.textContent = bonus.q; }
    }).then(thisRound(() => {
      if (winner.isHuman) return beginAnswer();
      const bot = BOT_ARCHETYPES.find(b => b.id === winner.id);
      startDialCountdown(BONUS_MS);
      botTimers.push(setTimeout(() => {
        scoreBonus(winner, Math.random() < clamp(getDiffObj().botAcc + bot.accShift, 0, 1));
      }, getDiffObj().botAnswerDelay));
    }));
  }

  function scoreBonus(player, correct) {
    $('bb-question-text').textContent = bonus.q;
    if (correct) player.score += 5;
    if (player.isHuman && correct) stats.bonuses++;
    player.status = correct ? '+5 · Bonus' : 'Bonus missed · 0';
    player.bubble = correct ? bonus.a : 'Miss';
    renderPlayers();
    reviewLog.push({q: 'Bonus · ' + bonus.q, a: bonus.a, winner: correct ? player.name : 'No one'});
    const result = correct ? 'That’s another five points.' : 'No points on that one.';
    const message = result + ' The answer is ' + bonus.a + '.';
    setVerdict(message, correct ? 'good' : 'warn');
    $('bb-phase').textContent = player.status;
    advanceAfter(message);
  }

  function advanceAfter(message) {
    clearTimers();
    phase = 'resolved';
    $('bb-pause').disabled = false;
    $('bb-next').hidden = false;
    setDial(0, 'DONE', '');
    const score = handsFree ? ' Your score is ' + players.find(p => p.isHuman).score + '.' : '';
    speakText(message + score).then(thisRound(() => {
      nextAutoTimer = setTimeout(nextQuestion, 1800);
    }));
  }

  function resolveDeadQuestion(reason) {
    clearTimers();
    stopSpeaking();
    stopRecognition();
    phase = 'feedback';
    $('bb-pause').disabled = true;
    $('bb-buzz').disabled = true;
    $('bb-question-text').textContent = currentQ.q;
    $('bb-read-fill').style.width = '100%';
    $('bb-phase').textContent = 'Toss-up dead';
    setVerdict(`${reason} The correct answer is: "${currentQ.a}".`, 'warn');
    setDial(0, '0.0s', 'urgent');

    reviewLog.push({ q: currentQ.q, a: currentQ.a, winner: 'No one', isHuman: false });
    $('bb-next').hidden = false;

    advanceAfter(reason + ' The answer is ' + currentQ.a + '.');
  }

  function finishMatch() {
    round++;
    clearTimers();
    stopSpeaking();
    stopRecognition();
    phase = 'idle';
    matchActive = false;
    releaseScreen();

    const ranked = players.slice().sort((a, b) => b.score - a.score);
    const myScore = ranked.find(p => p.isHuman).score;
    const myRank = ranked.findIndex(p => p.score === myScore) + 1;
    const tied = ranked.filter(p => p.score === myScore).length > 1;
    const ord = myRank === 1 ? '1st' : myRank === 2 ? '2nd' : myRank === 3 ? '3rd' : '4th';
    $('bb-result-title').textContent = tied ? `Tied for ${ord} place` : myRank === 1 ? 'Victory · 1st Place!' : `You finished ${ord}`;

    const standings = $('bb-standings');
    standings.replaceChildren();
    ranked.forEach(p => {
      const idx = ranked.findIndex(player => player.score === p.score);
      const row = el('div', undefined, 'bb-standing-row' + (idx === 0 ? ' is-first' : ''));
      row.append(
        el('span', `#${idx + 1}`, 'bb-standing-rank'),
        el('span', p.name, 'bb-standing-name'),
        el('span', `${p.score} pts`, 'bb-standing-score')
      );
      standings.append(row);
    });

    const myStats = $('bb-my-stats');
    myStats.replaceChildren();
    const totalAttempts = stats.correct + stats.wrong;
    const acc = totalAttempts ? Math.round((stats.correct / totalAttempts) * 100) + '%' : '—';
    const avgBuzz = stats.buzzTimes.length
      ? (stats.buzzTimes.reduce((a, b) => a + b, 0) / stats.buzzTimes.length / 1000).toFixed(1) + 's'
      : '—';
    [
      [String(stats.correct), 'Correct'],
      [String(stats.wrong), 'Wrong'],
      [acc, 'Buzz Accuracy'],
      [avgBuzz, 'Avg Buzz Time'],
      [String(stats.bonuses), 'Bonuses won']
    ].forEach(([val, lbl]) => {
      const c = el('div', undefined, 'bb-stat-card');
      c.append(el('strong', val), el('span', lbl));
      myStats.append(c);
    });

    const review = $('bb-review');
    review.replaceChildren();
    reviewLog.forEach((item, i) => {
      const div = el('div', undefined, 'bb-review-item');
      div.append(
        el('p', `${i + 1}. ${item.q}`, 'bb-review-q'),
        el('p', `Answer: ${item.a}`, 'bb-review-a'),
        el('p', `Winner: ${item.winner}`, 'bb-review-who')
      );
      review.append(div);
    });

    showSection('summary');
    speakText(myRank === 1 ? 'Match complete! Congratulations on first place!' : `Match complete. You finished ${ord}.`);
  }

  // ---------------- EVENTS & INIT ----------------

  function bindEvents() {
    $('bb-hands').disabled = !SpeechRec || !synth;
    if (!synth) $('bb-mic-note').textContent = 'Moderator audio is unavailable in this browser. Use the on-screen questions and buzzer.';
    if (!synth) $('bb-audio-only').disabled = true;
    document.addEventListener('visibilitychange', keepAwake);
    $('bb-test-mic').onclick = testMicrophone;
    $('bb-test-voice').onclick = () => speakText('Welcome to Scholar Cats Brain Brawl. Good luck, cadets!');
    $('bb-start').onclick = startMatch;
    $('bb-buzz').onclick = humanBuzz;
    $('bb-done-speaking').onclick = submitHumanAnswer;
    $('bb-fallback-form').onsubmit = ev => {
      ev.preventDefault();
      submitHumanAnswer();
    };
    $('bb-next').onclick = nextQuestion;

    $('bb-mute').onclick = () => {
      muted = !muted;
      $('bb-mute').textContent = muted ? 'Muted' : 'Voice On';
      $('bb-mute').setAttribute('aria-pressed', String(muted));
      if (muted) {
        if (handsFree) {
          if (phase === 'reading' || phase === 'open') stopRecognition();
          disableHands('Voice buzzer off. Tap Buzz or press Space.');
        }
        stopSpeaking();
        if (bonus) $('bb-question-text').textContent = bonus.q;
        else if (phase === 'open') $('bb-question-text').textContent = currentQ.q;
      }
    };

    $('bb-pause').onclick = () => {
      if (!paused) {
        paused = true;
        stopRecognition();
        releaseScreen();
        round++;
        stopSpeaking();
        clearTimers();
        $('bb-buzz').disabled = true;
        $('bb-pause').textContent = 'Resume';
        $('bb-phase').textContent = 'Paused';
      } else {
        paused = false;
        keepAwake();
        if (phase === 'resolved') return nextQuestion();
        $('bb-pause').textContent = 'Pause';
        readClue(0);
      }
    };

    $('bb-quit').onclick = () => {
      if (confirm('End this match early and view standings?')) finishMatch();
    };

    $('bb-rematch').onclick = startMatch;
    $('bb-back-setup').onclick = () => {
      clearTimers();
      stopSpeaking();
      stopRecognition();
      showSection('setup');
    };

    // Spacebar buzz shortcut (never hijacks text inputs)
    document.addEventListener('keydown', ev => {
      if (ev.code !== 'Space') return;
      const tag = (ev.target && ev.target.tagName || '').toLowerCase();
      if (['input', 'textarea', 'select', 'a'].includes(tag)) return;
      if (tag === 'button' && arenaSec.contains(ev.target)) return;
      if (arenaSec.hidden || paused || ev.repeat) return;
      if (!$('bb-buzz').disabled) {
        ev.preventDefault();
        humanBuzz();
      } else if (!$('bb-next').hidden) {
        ev.preventDefault();
        nextQuestion();
      }
    });
  }

  function init() {
    buildDialTicks();
    renderDifficultyButtons();
    updateMicBadge();
    bindEvents();

    if (synth) {
      populateVoices();
      if ('onvoiceschanged' in synth) synth.onvoiceschanged = populateVoices;
    }

    // These are the categories returned by brawlClassify_ in Code.gs.
    availableTopics = ['Cadet skills', 'Citizenship', 'General studies', 'Health & fitness',
      'History', 'Leadership', 'Naval operations', 'Navigation', 'Science'];
    renderTopics();
    if (window.SC?.getToken?.()) showSection('setup');
    else showSection('auth');
  }

  init();
})();
