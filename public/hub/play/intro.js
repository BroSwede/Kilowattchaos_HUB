// The Kilowatt Chaos intro: a bolt strikes, the KC mark charges up in team colours with a crackle of arcs,
// and KILOWATT CHAOS slams in. About 2.6 seconds, skippable with a tap, a click or any key or button.
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function playIntro(stage, { sub = 'BIOBUZZ · LET’S PLAY', short = false } = {}) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'kc-intro' + (short ? ' is-short' : '');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Kilowatt Chaos');
    el.innerHTML = `
      <svg class="kc-strike" viewBox="0 0 400 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path class="kc-strike-glow" d="M228 -10 L170 170 L232 178 L150 360 L214 366 L118 610"/>
        <path class="kc-strike-core" d="M228 -10 L170 170 L232 178 L150 360 L214 366 L118 610"/>
      </svg>
      <div class="kc-flash"></div>
      <div class="kc-center">
        <div class="kc-markwrap"><svg class="kc-arcs" viewBox="-160 -160 320 320" aria-hidden="true"></svg><div class="kc-mark"></div></div>
        <div class="kc-word">${'KILOWATT CHAOS'.split('').map((c, i) => `<span style="--i:${i}">${c === ' ' ? '&nbsp;' : c}</span>`).join('')}</div>
        <div class="kc-sub">${sub}</div>
      </div>
      <button class="kc-skip" type="button">Skip</button>`;
    stage.appendChild(el);
    const arcs = el.querySelector('.kc-arcs');
    let done = false, timer = 0, arcTimer = 0;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer); clearInterval(arcTimer);
      window.removeEventListener('keydown', onKey, true);
      el.classList.add('out');
      setTimeout(() => { el.remove(); resolve(); }, 320);
    };
    const onKey = (e) => { e.preventDefault(); e.stopPropagation(); finish(); };
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); finish(); });
    window.addEventListener('keydown', onKey, true);
    // A gamepad button also skips.
    const pads = () => [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean);
    const startPressed = pads().some((p) => p.buttons.some((b) => b.pressed));
    const poll = () => { if (done) return; if (!startPressed && pads().some((p) => p.buttons.some((b) => b.pressed))) finish(); else requestAnimationFrame(poll); };
    requestAnimationFrame(poll);

    if (reduced) { el.classList.add('is-still'); timer = setTimeout(finish, 1200); return; }
    // Electric arcs crackling round the mark while it charges.
    const arc = () => {
      const n = 3 + ((Math.random() * 3) | 0);
      let h = '';
      for (let k = 0; k < n; k++) {
        const a0 = Math.random() * Math.PI * 2, span = 0.5 + Math.random() * 0.9, R = 118 + Math.random() * 26;
        let d = '';
        for (let i = 0; i <= 7; i++) {
          const a = a0 + (span * i) / 7, r = R + (Math.random() - 0.5) * 26;
          d += `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
        }
        h += `<path d="${d}" class="${k % 2 ? 'y' : 'c'}"/>`;
      }
      arcs.innerHTML = h;
    };
    setTimeout(() => { if (!done) { arc(); arcTimer = setInterval(arc, 70); } }, short ? 150 : 420);
    setTimeout(() => { clearInterval(arcTimer); arcs.innerHTML = ''; }, short ? 900 : 1500);
    timer = setTimeout(finish, short ? 1500 : 2700);
  });
}
