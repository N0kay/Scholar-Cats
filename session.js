// Shared student flow for Highlighters and Test.
let countdownTimer;
let studentSync;

// Keep the notification private to this activity, session and attempt.
function nameChannel(code, id) {
  if (!window.BroadcastChannel) return null;
  return new BroadcastChannel([KEY, code, id].join(':'));
}

async function hostAction(body) {
  const host = H;
  const request = {authToken:SC.getToken(),code: host.code, key: host.key, ...body};
  if (body.action !== 'rename') return api(request);
  const local = nameChannel(host.code, body.id);
  const remote = hostLinks.get(body.id)?.channel;
  const name = body.name.slice(0, 40);
  function notify(stage) {
    const message = JSON.stringify({stage, name});
    local?.postMessage(message);
    if (remote?.readyState === 'open') {
      try { remote.send(message); } catch { /* The next ping will reconcile. */ }
    }
  }
  notify('preview');
  try {
    await api(request);
    notify('saved');
  } catch (error) {
    notify('cancel');
    throw error;
  } finally {
    local?.close();
  }
}

function receiveRename(sync, event) {
  if (S?.linked || sync !== studentSync || typeof event.data !== 'string') return;
  let message;
  try { message = JSON.parse(event.data); } catch { return; }
  const {stage, name} = message || {};
  if (typeof name !== 'string' || !name || name.length > 40) return;
  clearTimeout(sync.previewTimeout);
  sync.revision++;
  sync.preview = null;
  if (stage === 'preview') {
    // A failed save or a lost connection must not leave a provisional name up.
    sync.preview = name;
    sync.previewTimeout = setTimeout(() => {
      sync.preview = null;
      paint();
      ping();
    }, 30000);
  } else if (stage === 'saved') {
    S.name = name;
    save();
  }
  paint();
}

function stopStudentSync() {
  if (!studentSync) return;
  clearTimeout(studentSync.timeout);
  clearTimeout(studentSync.previewTimeout);
  studentSync.link?.close();
  studentSync.channel?.close();
  studentSync = null;
}

// Never queue multiple spreadsheet requests for the same student.
async function ping() {
  const sync = studentSync;
  if (!sync || !S || H) return;
  if (sync.pending) return sync.pending;
  clearTimeout(sync.timeout);
  const readyToSubmit = S.st === DONE() || S.ended;
  sync.pending = pollStudent(sync);
  const success = await sync.pending;
  if (studentSync !== sync) return;
  sync.pending = null;
  if (S.ended && S.sent) return stopStudentSync();
  if (!readyToSubmit && (S.st === DONE() || S.ended)) return ping();
  const delay = !success || document.hidden ? 6000 :
    S.sent ? 4500 : S.status==='running' ? 2000 : 1250;
  sync.timeout = setTimeout(ping, delay);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && studentSync) ping();
});

function enter() {
  clearInterval(timer);
  stopStudentSync();
  const sync = studentSync = {channel: nameChannel(S.code, S.id), revision: 0};
  sync.receive = event => receiveRename(sync, event);
  if (sync.channel) sync.channel.onmessage = sync.receive;
  T = build(S.seed);
  S.corrections ??= S.bonus || {};
  delete S.bonus;
  if (S.st > 0 || Object.keys(S.ans).length) S.intro = true;
  if (S.ended || S.st === DONE()) results();
  else if (S.intro) renderStage();
  else put([]);
  gate();
  ping();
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

// Both activities share one landing scene. The live timer and exercise keep their own layout.
function initSessionScene(){
  const main=document.querySelector('body.highlighters > main');
  if(!main)return;
  const test=document.body.classList.contains('testing');
  const scene=document.createElement('div');
  scene.className='session-scene';
  scene.ariaHidden='true';
  main.prepend(scene);
  const heading=document.createElement('div');
  heading.className='activity-heading';
  const kicker=document.createElement('p');
  kicker.textContent='NJROTC  /  Academic Team';
  const title=document.createElement('h1');
  title.textContent=test?'Test':'Highlighters';
  heading.append(kicker,title);
  main.append(heading);
  const homeScreen=main.querySelector('#m');
  function decorate(){
    const buttons=homeScreen.querySelectorAll('button');
    const choosing=buttons.length===2 && !homeScreen.querySelector('input,h2');
    document.body.classList.toggle('choosing',choosing);
    if(!choosing)return;
    const icons=['M3 4h18v13H3z M8 21h8 M12 17v4 M9 8l6 3-6 3z','M13 3h7v18h-7 M3 12h13 M10 6l6 6-6 6'];
    buttons.forEach((button,i)=>{
      if(button.querySelector('svg'))return;
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 24 24');
      svg.setAttribute('aria-hidden','true');
      const shape=document.createElementNS(svg.namespaceURI,'path');
      shape.setAttribute('d',icons[i]);
      svg.append(shape);
      button.prepend(svg);
    });
  }
  new MutationObserver(decorate).observe(homeScreen,{childList:true});
  decorate();

  function size(){
    main.style.setProperty('--top-space',(main.getBoundingClientRect().top+scrollY)+'px');
  }
  const observer=new ResizeObserver(size);
  for(const el of document.querySelectorAll('.mast,.local-preview'))observer.observe(el);
  window.addEventListener('resize',size);
  size();
}
initSessionScene();
