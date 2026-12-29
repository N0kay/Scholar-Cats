// Shared student flow for Highlighters and Test.
let countdownTimer;

function enter() {
  clearInterval(timer);
  T = build(S.seed);
  S.corrections ??= S.bonus || {};
  delete S.bonus;
  if (S.st > 0 || Object.keys(S.ans).length) S.intro = true;
  if (S.ended || S.st === DONE()) results();
  else if (S.intro) renderStage();
  else put([]);
  gate();
  ping();
  timer = setInterval(ping, 6000);
}

function gate() {
  if (!S || S.ended || S.st === DONE()) return unblock();
  if (S.status === 'waiting') return block('Waiting for the host to start');
  if (S.status === 'paused') return block('Paused by the host');
  if (S.status !== 'running') return block('Checking session status…');
  if (S.intro) return unblock();
  if (cover?.classList.contains('intro')) return;

  unblock();
  m.inert = true;
  cover = el('div', null, 'intro');
  cover.setAttribute('role', 'status');
  document.body.append(cover);
  const subtitle = el('div', document.body.classList.contains('testing')
    ? 'Test · ' + QN() + (QN() === 1 ? ' question' : ' questions')
    : 'Highlighters · Section 1 · Study', 'sub');
  const steps = ['3', '2', '1', 'GO!'];
  function next() {
    if (steps.length) {
      cover.replaceChildren(el('div', steps.shift(), 'num'), subtitle);
      countdownTimer = setTimeout(next, 900);
      return;
    }
    unblock();
    S.intro = true;
    save();
    renderStage();
  }
  next();
}

function show() {
  if (S.st === DONE() || S.ended) {
    results();
    if (S.st === DONE()) ping();
    return;
  }
  renderStage();
}

function missedItem(q, i) {
  const card = el('div', null, 'q');
  const input = el('input');
  input.placeholder = 'Type the correct answer';
  input.setAttribute('aria-label', 'Correction for question ' + (i + 1));
  const feedback = el('p', null, 'tiny');
  feedback.setAttribute('role', 'status');
  const check = btn('Check', () => {
    if (!norm(input.value) || norm(input.value) !== norm(q.c)) {
      feedback.textContent = 'Not quite. Try again.';
      return;
    }
    S.corrections[i] = true;
    save();
    markCorrected();
  });
  function markCorrected() {
    input.value = q.c;
    input.disabled = check.disabled = true;
    feedback.textContent = 'Correction saved';
  }
  if (S.corrections[i]) markCorrected();
  card.append(el('b', (i + 1) + '. ' + q.q),
    el('p', 'Your answer: ' + (S.ans[i] || 'No answer')),
    el('p', 'Correct answer: ' + q.c + (q.fix ? ' (' + q.fix + ')' : ''), 'correct'),
    input, check, feedback);
  return card;
}
