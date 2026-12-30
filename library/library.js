const reels = [
  {id: '01', title: 'Citizenship at school', keywords: 'membership fence wire responsibility', seconds: 16},
  {id: '02', title: 'Loyalty and protection', keywords: 'citizenship country flag', seconds: 16},
  {id: '03', title: 'Choosing a representative', keywords: 'representation lunch vote', seconds: 17},
  {id: '04', title: 'Who pays for public services?', keywords: 'taxes streetlight roads school', seconds: 15},
  {id: '05', title: 'Respect in a debate', keywords: 'disagree listening fairness', seconds: 16},
  {id: '06', title: 'Voting for a friend', keywords: 'practice election bus drill candidates', seconds: 17},
  {id: '07', title: 'Civic virtue', keywords: 'cleanup volunteer tables bus', seconds: 16},
  {id: '08', title: 'How towns get a voice', keywords: 'representation classical republicanism republic vote', seconds: 21},
  {id: '09', title: 'Overriding a veto', keywords: 'checks and balances congress president law', seconds: 17},
  {id: '10', title: 'Remembering Flight 93', keywords: 'citizenship September 11 memorial courage', seconds: 23}
];

const grid = document.querySelector('#reels');
const search = document.querySelector('#search');
const dialog = document.querySelector('dialog');
const video = dialog.querySelector('video');
const error = dialog.querySelector('#error');
const previous = dialog.querySelector('#previous');
const next = dialog.querySelector('#next');
let selection = [];
let current;

function browse() {
  const query = search.value.trim().toLowerCase();
  selection = reels.filter(reel => (reel.title + ' ' + reel.keywords).toLowerCase().includes(query));
  const cards = selection.map((reel, index) => {
    const card = document.querySelector('#card').content.firstElementChild.cloneNode(true);
    card.querySelector('img').src = 'u3c1/' + reel.id + '.webp';
    card.querySelector('.duration').textContent = '0:' + reel.seconds;
    card.querySelector('.topic').textContent = reel.title;
    card.addEventListener('click', () => play(index));
    return card;
  });
  grid.replaceChildren(...cards);
  document.querySelector('#count').textContent = cards.length + (cards.length === 1 ? ' reel' : ' reels');
  document.querySelector('#empty').hidden = cards.length > 0;
}

function play(index) {
  const reel = selection[index];
  current = index;
  const path = 'u3c1/' + reel.id;
  document.querySelector('#title').textContent = reel.title;
  document.querySelector('#position').textContent = (index + 1) + ' / ' + selection.length;
  previous.disabled = index === 0;
  next.disabled = index === selection.length - 1;
  error.hidden = true;
  video.poster = path + '.webp';
  video.src = path + '.mp4';
  // Offline previews already have the highlighted captions burned into each frame.
  video.replaceChildren();
  if (location.protocol !== 'file:') {
    const track = document.createElement('track');
    track.kind = 'captions';
    track.label = 'English';
    track.srclang = 'en';
    track.src = path + '.vtt';
    video.append(track);
  }
  if (!dialog.open) dialog.showModal();
  video.play().catch(() => {
    if (video.error) error.hidden = false;
  });
}

search.addEventListener('input', browse);
document.querySelector('#clear').onclick = () => {
  search.value = '';
  browse();
  search.focus();
};
previous.onclick = () => play(current - 1);
next.onclick = () => play(current + 1);
document.querySelector('#close').onclick = () => dialog.close();
dialog.onclose = () => {
  video.pause();
  video.removeAttribute('src');
  video.replaceChildren();
  video.load();
};
video.onerror = () => { if (dialog.open) error.hidden = false; };
browse();