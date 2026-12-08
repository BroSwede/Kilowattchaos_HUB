// The opener at the top of the one page: plays the sizzle loop that fits the screen (wide, or the tall cut on a phone
// held upright). With "reduce motion" or Data Saver on, the still picture stays instead.
const v = document.getElementById('heroVid');
if (v) {
  const upright = matchMedia('(max-aspect-ratio: 6/5)');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || !!(navigator.connection && navigator.connection.saveData);
  const pick = () => {
    if (still) return;
    const src = `/hub/assets/hero/sizzle-${upright.matches ? 'tall' : 'wide'}.mp4`;
    if (v.dataset.src === src) return;
    v.dataset.src = src; v.src = src;
    v.play().catch(() => {});   // a phone in low power mode will not autoplay: the still shows
  };
  v.addEventListener('playing', () => v.classList.add('is-on'));
  pick();
  upright.addEventListener('change', pick);
  // Only play while it is on screen.
  new IntersectionObserver(([e]) => { if (still || !v.dataset.src) return; if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }).observe(v);
  // From the opener, the down keys go to the first stop of the tour (the tour's own keys skip ahead one stop).
  addEventListener('keydown', (e) => {
    if (scrollY > innerHeight * 0.5 || !['ArrowDown', 'PageDown'].includes(e.key)) return;
    if (document.querySelector('dialog[open]') || e.target.closest('input, textarea, select')) return;
    e.preventDefault(); e.stopPropagation();
    document.querySelector('.hero-go').click();
  }, true);
}
