(() => {
  const highlighters = document.body.classList.contains('highlighters');
  const testing = document.body.classList.contains('testing');
  const quick = document.body.classList.contains('quick');
  const brawl = document.body.classList.contains('brain-brawl');
  const leaderboard = document.body.classList.contains('leaderboard');
  const account = document.body.classList.contains('account');
  const legal = document.body.classList.contains('legal');
  let signedUser = null;
  try {
    localStorage.removeItem('scholarcats_auth_v1');
    signedUser = JSON.parse(sessionStorage.getItem('scholarcats_auth_v1') || 'null')?.user || null;
  } catch {}
  const links = [
    ['home', 'Home', '<path d="M3 11 12 3l9 8M5 10v11h5v-7h4v7h5V10"/>'],
    ['library', 'Library', '<path d="M4 4v16M9 4v16m5-15 5 15M14 4l5 16"/>'],
    ['highlighters', 'Highlighters', '<path d="m6 13 9-10 6 6-10 9-5-5Zm2 3-3 3h5l1-2M3 21h12"/>'],
    ['test', 'Test', '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v4H9zm0 9 2 2 4-4m-6 7h6"/>'],
    ['quick-hits', 'Quick Hits', '<path d="M14 2 4 14h7l-1 8 10-13h-7l1-7Z"/>'],
    ['brain-brawl', 'Brain Brawl', '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3M8 22h8"/>'],
    ['leaderboard', 'Leaderboard', '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4v2a3 3 0 0 0 3 3m10-5h3v2a3 3 0 0 1-3 3"/>'],
    ['account', signedUser?.displayName || 'Account', '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.8-4 14.2-4 16 0"/>']
  ];
  const nav = document.createElement('nav');
  nav.className = 'mast';
  nav.setAttribute('aria-label', 'Scholar Cats');
  const icon = path => '<svg viewBox="0 0 24 24" aria-hidden="true">' + path + '</svg>';
  const library = highlighters || testing || quick || brawl || leaderboard || account || legal ? 'index.html' : '';
  const logo = '<a class="wordmark" href="' + library + '#home"><img src="assets/cat.png" alt="">Scholar <span>Cats</span></a>';
  const pageMap = {
    highlighters: 'highlighters.html',
    test: 'test.html',
    'quick-hits': 'quick-hits.html',
    'brain-brawl': 'brain-brawl.html',
    leaderboard: 'leaderboard.html',
    account: 'account.html'
  };
  const tab = ([id,title,shape]) => {
    const target = pageMap[id] || (library + '#' + id);
    const label = String(title).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
    return '<a href="' + target + '" data-page="' + id + '">' + icon(shape) + label + '</a>';
  };
  const activities = new Set(['highlighters', 'test', 'quick-hits', 'brain-brawl']);
  const activityLinks = links.filter(([id]) => activities.has(id)).map(tab).join('');
  const tabs = links.map(link => {
    if (link[0] === 'highlighters') return `
      <details class="activities-menu">
        <summary>${icon('<path d="M2 12h5l3-8 4 16 3-8h5"/>')} Activities</summary>
        <div class="activity-links">${activityLinks}</div>
      </details>`;
    return activities.has(link[0]) ? '' : tab(link);
  }).join('');
  nav.innerHTML = '<div class="wrap">' + logo + '<div class="tabs-site">' + tabs + '</div><button type="button" aria-label="Switch to light theme"></button></div>';
  const menu = nav.querySelector('.activities-menu');
  const summary = menu.querySelector('summary');
  let hoverTimer;
  menu.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(hoverTimer);
    close();
    menu.open = true;
  });
  menu.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') hoverTimer = setTimeout(() => menu.open = false, 180);
  });
  // Hover has already opened the menu when a mouse user clicks.
  summary.addEventListener('click', event => {
    if (event.pointerType === 'mouse' && menu.open) event.preventDefault();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
      menu.open = false;
      if (menu.contains(event.target)) summary.focus();
    }
  });
  const dismiss = event => {
    if (!menu.contains(event.target)) menu.open = false;
  };
  document.addEventListener('pointerdown', dismiss);
  document.addEventListener('focusin', dismiss);
  menu.querySelector('.activity-links').addEventListener('click', () => menu.open = false);
  const skip = document.createElement('a');
  skip.className = 'skip-link';
  skip.href = '#main-content';
  skip.textContent = 'Skip to main content';
  document.body.prepend(nav);
  document.body.prepend(skip);
  addEventListener('DOMContentLoaded', () => {
    const main = document.querySelector('main');
    if (main && !main.id) main.id = 'main-content';
  });
  function active() {
    if (legal) {
      for (const a of nav.querySelectorAll('[data-page]')) a.removeAttribute('aria-current');
      return;
    }
    const id = account ? 'account' : leaderboard ? 'leaderboard' : testing ? 'test' : quick ? 'quick-hits' : brawl ? 'brain-brawl' : highlighters ? 'highlighters' : location.hash.split('/')[0].slice(1);
    const page = links.some(link => link[0] === id) ? id : 'home';
    for (const a of nav.querySelectorAll('[data-page]')) {
      if (a.dataset.page === page) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
  }
  active();
  window.addEventListener('hashchange', active);
  const theme = nav.querySelector('button');
  const accountTab=nav.querySelector('[data-page="account"]');
  // Ellipsize only the label, keeping the avatar and the account menu accessible.
  function fitAccountName(){
    const value=Array.from(accountTab.childNodes).find(n=>n.nodeType===Node.TEXT_NODE && n.data.trim());
    if(!value)return;
    const label=document.createElement('span');
    label.className='account-caption';
    label.textContent=value.data;
    accountTab.title=value.data;
    value.replaceWith(label);
  }
  fitAccountName();
  new MutationObserver(fitAccountName).observe(accountTab,{childList:true});
  const flyout=document.createElement('div');
  flyout.className='account-menu';
  flyout.id='account-menu';
  flyout.hidden=true;
  flyout.setAttribute('aria-label','Profile pages');
  accountTab.after(flyout);
  accountTab.setAttribute('aria-controls',flyout.id);
  const close=()=>{
    flyout.hidden=true;
    accountTab.setAttribute('aria-expanded','false');
  };
  let leaveTimer;
  function open(){
    clearTimeout(leaveTimer);
    if(!signedUser)return;
    menu.open=false;
    const r=accountTab.getBoundingClientRect();
    flyout.hidden=false;
    flyout.style.top=(r.bottom-1)+'px';
    flyout.style.left=Math.max(8,Math.min(innerWidth-flyout.offsetWidth-8,r.right-flyout.offsetWidth))+'px';
    accountTab.setAttribute('aria-expanded','true');
  }
  function populate(user){
    signedUser=user;
    close();
    const pages=[['','My Profile'],['progress','My Progress']];
    if(['commander','co-commander'].includes(user?.role))pages.push(['command','Commander Portal']);
    pages.push(['danger','Danger Zone']);
    flyout.replaceChildren();
    for(const [id,label] of pages){
      const a=document.createElement('a');
      a.href='account.html'+(id?'?view='+id:'');
      a.textContent=label;
      if(id==='danger')a.className='risk-link';
      if(account && location.search===a.search)a.setAttribute('aria-current','page');
      flyout.append(a);
    }
    if(!user)accountTab.removeAttribute('aria-expanded');
  }
  populate(signedUser);
  window.refreshAccountMenu=populate;
  for(const target of [accountTab,flyout]){
    target.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')open()});
    target.addEventListener('pointerleave',()=>{leaveTimer=setTimeout(close,180)});
    target.addEventListener('focusout',e=>{if(!flyout.contains(e.relatedTarget) && e.relatedTarget!==accountTab)close()});
  }
  accountTab.addEventListener('click',e=>{
    if(signedUser && !matchMedia('(hover:hover)').matches && flyout.hidden){
      e.preventDefault();open();
    }
  });
  accountTab.addEventListener('keydown',e=>{
    if(signedUser && e.key==='ArrowDown'){
      e.preventDefault();open();flyout.firstElementChild.focus();
    }
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!flyout.hidden){close();accountTab.focus()}});
  document.addEventListener('pointerdown',e=>{if(!accountTab.contains(e.target)&&!flyout.contains(e.target))close()});
  addEventListener('resize',close);
  addEventListener('scroll',close,{passive:true});
  function apply(light) {
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    nav.querySelector('img').src = light ? 'assets/cat-light.png' : 'assets/cat.png';
    theme.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
    theme.innerHTML = icon(light ? '<path d="M20 14a9 9 0 0 1-10-11A9.2 9.2 0 1 0 20 14Z"/>' :
      '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>');
  }
  theme.onclick = () => {
    apply(document.documentElement.dataset.theme !== 'light');
    try { localStorage.setItem('scholar-theme',document.documentElement.dataset.theme); } catch {}
  };
  try { apply(localStorage.getItem('scholar-theme') === 'light'); } catch { apply(false); }
})();
