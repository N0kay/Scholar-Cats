const $ = selector => document.querySelector(selector);
const grid = $('#items');
const heading = $('#heading');
const book = $('#book');
const unit = $('#unit');
const search = $('#search');
const dialog = $('dialog');
const video = $('video');
const photos = ["intro.webp", "careers.webp", "motivation.webp", "relationships.webp", "attitudes.webp", "citizenship.webp", "unit3-ch2.webp", "unit3-ch3.webp"];
const pad = n => String(n).padStart(2,'0');
const clock = n => Math.floor(n / 60) + ':' + pad(Math.floor(n % 60));
const duration = list => list.reduce((total,reel) => total + reel.duration,0);
const count = (n,word) => n + ' ' + word + (n === 1 ? '' : 's');
const chapterUrl = c => '#library/' + c.unit + '/' + c.chapter;
const locationText = c => 'Unit ' + c.unit + ' / Chapter ' + c.chapter;
const base = reel => 'library/' + reel.chapter.folder + '/' + pad(reel.number);
const all = chapters.flatMap(chapter => chapter.reels.map((r,i) => ({...r,chapter,number:i+1})));
let queue = [], current = 0;
let chapter;

function bookChapters() {
  return chapters.filter(c => (c.book || 'NS1') === book.value);
}

function updateUnits(selected = 'all') {
  const units = [...new Set(bookChapters().map(c => c.unit))].sort((a,b) => a-b);
  unit.replaceChildren(new Option('All units','all'), ...units.map(n => new Option('Unit ' + n,String(n))));
  unit.value = units.some(n => String(n) === String(selected)) ? String(selected) : 'all';
}

function card(c) {
  const link = document.createElement('a');
  link.className = 'tile';
  link.href = chapterUrl(c);
  const image = c.photo || 'assets/' + photos[chapters.indexOf(c)];
  link.style.setProperty('--order',chapters.indexOf(c));
  link.innerHTML = `<span class="photo">
      <img src="${image}" alt="">
      <span class="meta">Unit ${c.unit} <b>/</b> Chapter ${pad(c.chapter)}</span>
      <span class="time">${clock(duration(c.reels))}</span>
    </span>
    <span class="name">${c.title}</span>
    <span class="bottom">${count(c.reels.length,'video')}</span>`;
  return link;
}

function reelCard(reel,index) {
  const button = document.createElement('button');
  button.className = 'tile';
  button.style.setProperty('--order',Math.min(7,index));
  button.innerHTML = `<span class="thumb">
    <img src="${base(reel)}.webp" alt="" loading="lazy">
    <span class="play" aria-hidden="true"></span>
    <span class="time">${clock(Math.round(reel.duration))}</span>
    </span>
    <span class="name"></span>
    <span class="bottom">${chapter ? 'Video ' + pad(reel.number) : locationText(reel.chapter)}</span>`;
  button.querySelector('.name').textContent = reel.title;
  button.onclick = () => play(index);
  return button;
}

function render() {
  const q = search.value.trim().toLowerCase();
  const collection = bookChapters().filter(c => unit.value === 'all' || String(c.unit) === unit.value);
  grid.replaceChildren();
  heading.replaceChildren();
  const title = document.createElement('div');
  title.className = 'heading';
  const name = document.createElement('h2');
  const total = document.createElement('p');
  total.setAttribute('role','status');
  title.append(name,total);
  if (chapter || q) {
    const crumb = document.createElement('div');
    crumb.className = 'crumbs';
    crumb.innerHTML = '<a href="#library">← All chapters</a>';
    if (chapter) crumb.append(' / ' + locationText(chapter));
    crumb.querySelector('a').onclick = () => {
      search.value = '';
      unit.value = 'all';
      if (!chapter) render();
    };
    heading.append(crumb);
  }
  heading.append(title);
  grid.classList.toggle('reels',Boolean(chapter || q));
  if (!chapter && !q) {
    name.textContent = 'Chapters';
    const n = collection.reduce((sum,c) => sum + c.reels.length,0);
    total.textContent = count(collection.length,'chapter') + '  ·  ' + count(n,'video');
    grid.append(...collection.map(card));
  } else {
    name.textContent = chapter ? chapter.title : 'Search results';
    queue = all.filter(r => collection.includes(r.chapter) && (!chapter || r.chapter === chapter) &&
      [r.title,r.chapter.title,locationText(r.chapter)].join(' ').toLowerCase().includes(q));
    total.textContent = count(queue.length,'video');
    grid.append(...queue.map(reelCard));
  }
  if (!grid.childElementCount) {
    const message = document.createElement('p');
    message.textContent = collection.length ? 'No videos match your search.' : 'No videos in this textbook yet.';
    grid.append(message);
  }
}

function route() {
  if (dialog.open) dialog.close();
  const page = location.hash.slice(1).split('/')[0];
  if(page==='test'||page==='quick-hits'){location.replace(page==='test'?'test.html':'quick-hits.html');return}
  const empty = false;
  const home = !empty && page !== 'library';
  $('footer').hidden = empty;
  $('#home').hidden = !home;
  $('#shelf').hidden = empty || home;
  $('#empty').hidden = !empty;
  document.title = (home ? 'Home' : empty ? page === 'test' ? 'Test' : 'Quick Hits' : 'Library') + ' | Scholar Cats';
  window.scrollTo(0,0);
  if (empty) return;
  if (home) {
    mountHome();
    return;
  }
  chapter = chapters.find(c => chapterUrl(c) === location.hash);
  if (chapter) {
    book.value = chapter.book || 'NS1';
    updateUnits(chapter.unit);
  } else {
    updateUnits(unit.value || 'all');
  }
  search.value = '';
  search.placeholder = chapter ? 'Search this chapter' : 'Search videos';
  render();
}

function play(index) {
  if (index < 0 || index >= queue.length) return;
  current = index;
  const item = queue[index];
  $('#title').textContent = item.title;
  $('#description').textContent = item.description || '';
  $('#description').hidden = !item.description;
  $('#position').textContent = (index + 1) + ' / ' + queue.length;
  $('#prev').disabled = index === 0;
  $('#next').disabled = index === queue.length - 1;
  $('#error').hidden = true;
  video.replaceChildren();
  video.poster = base(item) + '.webp';
  video.src = item.video || base(item) + '.mp4';
  if (item.chapter.unit > 1 && location.protocol !== 'file:') {
    const track = document.createElement('track');
    track.src = base(item) + '.vtt';
    track.kind = 'captions';
    track.label = 'English';
    track.srclang = 'en';
    video.append(track);
  }
  if (!dialog.open) dialog.showModal();
  video.play().catch(() => {
    if (video.error) $('#error').hidden = false;
  });
}

video.onerror = () => { if (dialog.open) $('#error').hidden = false; };
$('#next').onclick = () => play(current+1);
$('#prev').onclick = () => play(current-1);
$('#close').onclick = () => dialog.close();
dialog.onclick = event => {
  if (event.target !== dialog) return;
  const b = dialog.getBoundingClientRect();
  if (event.clientX < b.left || event.clientX > b.right || event.clientY < b.top || event.clientY > b.bottom) dialog.close();
};
dialog.onclose = () => {
  video.pause();
  video.removeAttribute('src');
  video.replaceChildren();
  video.load();
};
search.oninput = render;
book.onchange = () => {
  search.value = '';
  if (chapter) history.replaceState(null,'','#library');
  chapter = undefined;
  updateUnits();
  render();
};
unit.onchange = () => {
  search.value = '';
  if (chapter) history.replaceState(null,'','#library');
  chapter = undefined;
  render();
};
window.addEventListener('hashchange',route);
route();
