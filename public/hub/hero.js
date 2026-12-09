// The intro film (rendered in Blender from the robot's CAD, tools/hero). It plays once as a splash over the page the
// first time the site is opened in a tab, then fades away to the tour. "Skip intro" or Esc ends it early, and the
// Intro button in the top bar plays it again. With "reduce motion" or Data Saver on, or when the link points at a
// stop, it does not play by itself (the small script next to the markup in page.tsx hides it before the first paint).
function initIntro() {
  const el = document.getElementById('intro');
  if (!el) return;
  window.__kwcIntro = 1;   // tells that small script the film is in hand, so its safety timer leaves it alone
  const v = document.getElementById('introVid'), skip = document.getElementById('introSkip'), play = document.getElementById('introPlay');
  const tour = document.getElementById('tour');
  const DIR = '/hub/assets/hero/intro-';
  let watch = 0, out = 0;
  // The wide cut, or the tall one on a screen held upright.
  const load = () => {
    const c = matchMedia('(max-aspect-ratio: 6/5)').matches ? 'tall' : 'wide';
    if (v.dataset.cut === c) return;
    v.dataset.cut = c;
    v.innerHTML = `<source src="${DIR}${c}.mp4" type="video/mp4"><source src="${DIR}${c}.webm" type="video/webm">`;
    v.load();
  };
  const finish = () => {
    clearTimeout(watch);
    try { sessionStorage.setItem('kwc-intro', '1'); } catch { /* private mode */ }
    if (el.hidden || el.classList.contains('is-out')) return;
    el.classList.add('is-out');
    if (tour) tour.inert = false;
    out = setTimeout(() => {
      const returnFocus = el.contains(document.activeElement);
      el.hidden = true; el.classList.remove('is-out'); v.pause();
      if (returnFocus) document.getElementById('introAgain')?.focus({ preventScroll: true });
    }, 1150);
  };
  const begin = (asked) => {
    clearTimeout(out); clearTimeout(watch);
    el.classList.remove('is-out'); el.hidden = false; play.hidden = true; v.removeAttribute('poster');
    if (tour) tour.inert = true;
    load();
    try { v.currentTime = 0; } catch { /* nothing loaded yet */ }
    // A phone in low power mode will not start a film by itself: show the still and a Play button instead.
    Promise.resolve(v.play()).catch(() => { if (asked) return finish(); v.poster = `${DIR}${v.dataset.cut}.jpg`; play.hidden = false; });
    // Never leave a black screen: if nothing is moving after 9 seconds, go to the site.
    watch = setTimeout(() => { if (play.hidden && v.currentTime === 0) finish(); }, 9000);
    skip.focus({ preventScroll: true });
  };
  v.addEventListener('ended', finish);
  v.addEventListener('playing', () => clearTimeout(watch));
  v.addEventListener('error', () => setTimeout(() => { if (v.networkState === 3) finish(); }, 60), true);   // no cut could be loaded
  skip.addEventListener('click', finish);
  play.addEventListener('click', () => begin(true));
  document.getElementById('introAgain')?.addEventListener('click', () => begin(true));
  // While the film is up the keys belong to it, not to the tour behind it.
  addEventListener('keydown', (e) => {
    if (el.hidden) return;
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); finish(); }
  }, true);
  if (!el.hidden) begin(false);
}
// Next can preload this module while the streamed page is still inserting the
// header. Wait for the Replay button and the inline autoplay preference check.
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initIntro, { once: true });
else initIntro();
