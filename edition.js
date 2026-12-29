// The cover layers move independently of the reading and playback surfaces.
const still = matchMedia('(prefers-reduced-motion: reduce)');
function mountHome() {
  const rail = document.querySelector('#featured');
  if (rail.childElementCount) return;
  const previous = document.querySelector('#earlier');
  const next = document.querySelector('#later');
  rail.append(...chapters.map(card));
  function bounds() {
    previous.disabled = rail.scrollLeft < 2;
    next.disabled = rail.scrollWidth - rail.scrollLeft - rail.clientWidth < 2;
  }
  function shift(direction) {
    const distance = rail.children[1].offsetLeft - rail.children[0].offsetLeft;
    rail.scrollBy({left:direction * distance, behavior:still.matches ? 'instant' : 'smooth'});
  }
  previous.onclick = () => shift(-1);
  next.onclick = () => shift(1);
  rail.addEventListener('scroll',bounds,{passive:true});
  new ResizeObserver(bounds).observe(rail);
  bounds();

  const scene = document.querySelector('.cover');
  const stage = scene.querySelector('.stage');
  let frame;
  scene.onpointermove = event => {
    if (event.pointerType !== 'mouse' || still.matches) return;
    const box = scene.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - .5;
    const y = (event.clientY - box.top) / box.height - .5;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      stage.style.setProperty('--x', x);
      stage.style.setProperty('--y', y);
    });
  };
  scene.onpointerleave = () => {
    cancelAnimationFrame(frame);
    stage.style.removeProperty('--x');
    stage.style.removeProperty('--y');
  };
}