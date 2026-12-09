// The learning site's one page (src/app/page.tsx): the real StarterBot in 3D, and a numbered tour of every
// explainer. Each stop flies the camera to the part it is about; "Open it up" runs that explainer in 3D.
// Move with the scroll wheel, the rail, arrow keys or a gamepad (D-pad or stick, A opens, B closes).
import { DIVES, LEVELS, openDive, closeDive, isDiveOpen, chapterFor, resolveDive } from './dive/index.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const icon = (id, cls = 'i sm') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Where the camera goes for each explainer: one part (framed close) or a whole system (the rest goes see-through).
// Explainers about things that are not a single part (code, math, fixing) show the whole robot.
const AIM = {
  intake: { sys: 'intake' }, wheels: { part: 'Mecanum Wheel' },
  motor: { part: 'Drive Motor' }, gears: { part: '100-Tooth Gear' }, battery: { part: '12V Battery' },
  power: { sys: 'power' }, frame: { sys: 'structure' }, hubs: { addons: 'hubs' }, sensors: { part: 'Launcher Motor' },
  math: {},
};
// One line that makes you want to open it.
const HOOK = {
  intake: 'Soft wheels squeeze a ball just enough to grab it. Too loose it slips, too tight it jams. Find the sweet spot.',
  wheels: 'Little angled rollers let the robot slide sideways. Spin each wheel yourself and see the forces add up.',
  motor: 'Pull a motor apart, follow a gear through the gearbox, and see how thin steel plates form its rotor.',
  gears: 'A small gear driving a big one trades speed for muscle. Mesh them and feel the trade.',
  battery: 'Ten small cells stacked in a pack. Open it up, then push volts and amps around and see what changes.',
  power: 'Every motor drinks current. Add them up against the 20 amp fuse and find out if the battery lasts a match.',
  frame: 'From red rock to a drilled aluminium channel: follow the metal through the factory.',
  hubs: 'The robot’s brain. Open the Control Hub and follow a stick push all the way to a spinning wheel.',
  sensors: 'Encoders count turns, the gyro feels rotation, colour sensors see. Watch each one read the world.',
  math: 'The loop that runs fifty times a second, the math that turns the robot to exactly 90 degrees, and why one wrong letter stops the robot.',
};

// Upgrades the team could add later. Each one links to the explainer (or page) that shows the idea behind it.
const UPGRADES = [
  { name: 'Colour detection',
    what: 'A colour sensor shines a small light on whatever is in front of it and measures how much red, green and blue bounces back. The code compares those three numbers and names the colour.',
    why: 'The robot can tell what it has picked up by itself, so the code can keep it, count it or push it back out without a driver having to look.',
    go: 'See how a colour sensor reads', dive: ['sensors', 'color'] },
  { name: 'Camera alignment',
    what: 'The field has square black and white tags on it, a bit like QR codes. A camera on the robot finds a tag and works out how far away it is and how far off centre the robot is pointing.',
    why: 'One button press lets the code turn the robot until it is square to the target, the same way every time, instead of lining up by eye.',
    go: 'See the turning math it uses', dive: ['math', 'pid'] },
  { name: 'Flower tower scoop',
    what: 'A flat blade tucked under the intake. When the robot drives into the tower bar the blade slides back and up, scoops, and springs back by itself. No motor and no servo.',
    why: 'It collects from the Flower tower without careful aiming and without using up a motor port.',
    go: 'See the design', href: '/flower-scoop' },
];

// ---------------------------------------------------------------- Stops
const STOPS = [{ key: 'intro' }];
for (const [lv] of LEVELS) for (const d of DIVES.filter((x) => x.level === lv)) STOPS.push({ key: d.key, d, lv });
STOPS.push({ key: 'next' });
STOPS.push({ key: 'play' });
const stopName = (s) => (s.d ? s.d.name : s.key === 'play' ? 'Drive it' : s.key === 'next' ? 'Later upgrades' : 'Start');
const levelName = Object.fromEntries(LEVELS.map(([id, name], i) => [id, `${i + 1} · ${name}`]));
const num = (i) => String(i).padStart(2, '0');

$('rail').innerHTML = STOPS.map((s, i) => `<button type="button" class="tour-dot" data-go="${i}" title="${esc(stopName(s))}">
  <span class="n">${s.key === 'intro' ? icon('zap') : s.key === 'play' ? icon('gamepad') : s.key === 'next' ? icon('sparkle') : num(i)}</span><span class="t">${esc(stopName(s))}</span></button>`).join('');

const stepHtml = (s, i) => {
  if (s.key === 'intro') return `<section class="tour-step tour-intro" data-i="${i}">
    <div class="eyebrow">Kilowatt Chaos · FTC team 37690</div>
    <h1>Open up a robot</h1>
    <p class="lead">This is our robot: a goBILDA StarterBot with our guards, number signs, hubs and wires, every part from the real CAD. Scroll, use the arrow keys or a gamepad, and the camera flies to each part. Open any of them up to see how it works, in 3D.</p>
    <div class="tour-acts"><button class="btn primary pill" type="button" data-go="1">Start the tour${icon('arrow')}</button><a class="btn soft pill" href="/play">${icon('gamepad')}Skip to driving it</a><a class="btn soft pill" href="/shot-lab">Pollen shot lab</a></div>
  </section>`;
  if (s.key === 'play') return `<section class="tour-step tour-play" data-i="${i}">
    <div class="eyebrow">The last stop</div>
    <h2>Now drive it</h2>
    <p class="lead">Take the same robot onto the BIOBUZZ field. Scoop POLLEN, back up to the HIVE and launch. Play a full match with an autonomous start, a partner and robots to beat.</p>
    <div class="tour-acts"><a class="btn primary pill" href="/play">${icon('gamepad')}Play</a><a class="btn soft pill" href="/shot-lab">Try the pollen shot lab</a></div>
    <p class="cap">Keyboard, gamepad or touch.</p>
  </section>`;
  if (s.key === 'next') return `<section class="tour-step tour-next" data-i="${i}" id="stop-next">
    <div class="eyebrow">Later on</div>
    <h2>Possible upgrades later on</h2>
    <p class="lead">Three upgrades the team could add later. None of them is on the robot yet.</p>
    <div class="tour-ups">${UPGRADES.map((u) => `<article class="tour-up">
      <h3>${esc(u.name)}</h3>
      <p>${esc(u.what)}</p>
      <p class="why"><b>Why it helps:</b> ${esc(u.why)}</p>
      ${u.href ? `<a class="btn soft pill" href="${u.href}">${esc(u.go)}${icon('arrow')}</a>` : `<button class="btn soft pill" type="button" data-dive="${u.dive[0]}" data-chapter="${u.dive[1]}">${esc(u.go)}${icon('arrow')}</button>`}
    </article>`).join('')}</div>
  </section>`;
  const d = s.d;
  return `<section class="tour-step" data-i="${i}" id="stop-${d.key}">
    <div class="eyebrow"><span class="tour-n">${num(i)}</span>${esc(levelName[s.lv] || '')}</div>
    <h2>${esc(d.name)}</h2>
    <p class="lead">${esc(HOOK[d.key] || d.blurb)}</p>
    <div class="tour-acts"><button class="btn primary pill" type="button" data-dive="${d.key}">${icon('max')}Open it up in 3D</button></div>
    <div class="tour-chaps" aria-label="Jump to a part of it">${d.tabs.map(([id, t], k) => `<button type="button" class="tour-chap" data-dive="${d.key}" data-chapter="${id}"><span>${k + 1}</span>${esc(t)}</button>`).join('')}</div>
  </section>`;
};
$('steps').innerHTML = STOPS.map(stepHtml).join('');
const steps = [...document.querySelectorAll('.tour-step')];

let current = -1;
function activate(i) {
  if (i === current) return;
  current = i;
  document.querySelectorAll('.tour-dot').forEach((b, k) => b.toggleAttribute('aria-current', k === i));
  steps.forEach((el, k) => el.classList.toggle('is-on', k === i));
  const s = STOPS[i];
  $('tourNow').textContent = s.d ? `${num(i)}  ${s.d.name}` : '';
  aim(s);
  const h = s.d ? `#${s.d.key}` : '';
  if (location.hash !== h && !isDiveOpen()) history.replaceState(null, '', `${location.pathname}${h}`);
}
function go(i) {
  i = Math.max(0, Math.min(STOPS.length - 1, i));
  steps[i].scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: narrow ? 'start' : 'center' });
  activate(i);
}
// The stop nearest the middle of the screen (on a phone, of the part under the robot) is the current one.
const narrow = matchMedia('(max-width: 899px)').matches;
const io = new IntersectionObserver((ents) => {
  for (const e of ents) if (e.isIntersecting) activate(+e.target.dataset.i);
}, { rootMargin: narrow ? '-52% 0px -40% 0px' : '-45% 0px -45% 0px' });
steps.forEach((el) => io.observe(el));

const open = (key, chapter) => openDive(key, { startAt: chapter || undefined, onClose: () => {
  const i = STOPS.findIndex(s => s.d?.key === key);
  if (i < 0) return;
  steps[i].scrollIntoView({behavior: 'instant', block: narrow ? 'start' : 'center'});
  activate(i);
  history.replaceState(history.state, '', `${location.pathname}${location.search}#${key}`);
  steps[i].querySelector('[data-dive]')?.focus({preventScroll:true});
} });
document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]');
  if (g) { go(+g.dataset.go); return; }
  const b = e.target.closest('[data-dive]');
  if (b) open(b.dataset.dive, b.dataset.chapter);
});

// ---------------------------------------------------------------- Keyboard and gamepad
const stepBy = (n) => go((current < 0 ? 0 : current) + n);
const openCurrent = () => { const s = STOPS[current]; if (s && s.d) open(s.d.key); else if (s && s.key === 'play') location.href = '/play'; else go(current <= 0 ? 1 : current + 1); };
addEventListener('keydown', (e) => {
  if (isDiveOpen() || e.target.closest('input, textarea, select')) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); stepBy(1); }
  else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); stepBy(-1); }
  else if (e.key === 'Enter' && !e.target.closest('button, a')) { e.preventDefault(); openCurrent(); }
});
let padPrev = {}, padWait = 0;
function pollPad(t) {
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  if (pads.length) {
    const p = pads[0], btn = (k) => !!(p.buttons[k] && p.buttons[k].pressed);
    const down = btn(13) || p.axes[1] > 0.6, up = btn(12) || p.axes[1] < -0.6;
    const fresh = (k, on) => { const was = padPrev[k]; padPrev[k] = on; return on && !was; };
    if (isDiveOpen()) { if (fresh('b', btn(1))) closeDive(); }
    else {
      if ((down || up) && t > padWait) { stepBy(down ? 1 : -1); padWait = t + 420; }
      if (!down && !up) padWait = 0;
      if (fresh('a', btn(0))) openCurrent();
    }
  }
  requestAnimationFrame(pollPad);
}
addEventListener('gamepadconnected', () => { document.documentElement.classList.add('has-pad'); }, { once: true });
requestAnimationFrame(pollPad);

// ---------------------------------------------------------------- The robot
let viewer = null, pending = null, aiming = false;
const phone = matchMedia('(pointer: coarse)').matches || /[?&]lite/.test(location.search);
// The add-on meshes from the team's Fusion export: the hubs are the orange, grey and label-coloured bodies.
const HUB_MATS = new Set(['c(0.87, 0.16, 0.01)', 'c(0.83, 0.83, 0.83)', 'c(0.87, 0.85, 0.78)', 'c(0.79, 0.49, 0.01)', 'c(0.14, 0.15, 0.17)']);
const groupOf = (m) => (m.parent && m.parent.name) || m.name;
const ADDON_TEST = {
  hubs: (m) => groupOf(m) === 'wires' || (groupOf(m) === 'body' && HUB_MATS.has(m.material.name || (m.userData.orig && m.userData.orig.name))),
};
function aim(s) {
  if (!viewer) { pending = s; return; }
  const a = (s.d && AIM[s.d.key]) || {};
  if (a.addons) {
    const test = ADDON_TEST[a.addons];
    if (viewer.addonsReady()) { viewer.focusAddons((m) => test(m)); return; }
    setTimeout(() => { if (STOPS[current] === s) aim(s); }, 500); // still loading: try again shortly
  }
  if (a.part) {
    viewer.focusSystem(null);
    const id = viewer.findPart(a.part);
    // The viewer reports every selection, ours included: mark it so onPick doesn't treat it as a reader's tap
    // (the sensors stop shows the launcher motor, which belongs to the launcher stop, and used to jump there).
    if (id) { aiming = true; try { viewer.select(id, { frame: true }); } finally { aiming = false; } return; }
  }
  viewer.select(null);
  if (a.sys) viewer.focusSystem(a.sys);
  else { viewer.focusSystem(null); viewer.resetView(); }
}
// Clicking a part on the robot offers a button to its stop. It never jumps by itself: on a phone a tap to stop
// a fling often lands on the robot, and a jump there threw readers back to the top of the page.
const pickBtn = document.createElement('button');
pickBtn.type = 'button'; pickBtn.className = 'btn soft pill sm tour-pick'; pickBtn.hidden = true;
$('viewport').appendChild(pickBtn);
// A cue that the robot is live and its parts can be picked. It stays until the first part is picked.
const hint = document.createElement('div');
hint.className = 'tour-hint'; hint.setAttribute('aria-hidden', 'true');
hint.innerHTML = `<i></i><b>${matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} any part</b><span>drag to turn it</span>`;
let picked = false;
try { picked = !!sessionStorage.getItem('kwc-picked'); } catch { /* private mode */ }
if (!picked) { $('viewport').appendChild(hint); setTimeout(() => hint.classList.add('is-rest'), 9000); }
let pickT = 0;
pickBtn.addEventListener('click', () => { const i = +pickBtn.dataset.i; pickBtn.hidden = true; if (i >= 0) go(i); });
function onPick(info) {
  if (aiming) return;
  if (info && hint.isConnected) { hint.remove(); try { sessionStorage.setItem('kwc-picked', '1'); } catch { /* private mode */ } }
  clearTimeout(pickT);
  const hit = info && chapterFor(info);
  const i = hit ? STOPS.findIndex((s) => s.d && s.d.key === hit[0]) : -1;
  if (i < 0 || i === current) { pickBtn.hidden = true; return; }
  pickBtn.dataset.i = String(i);
  pickBtn.textContent = `Go to ${STOPS[i].d.name}`;
  pickBtn.hidden = false;
  pickT = setTimeout(() => { pickBtn.hidden = true; }, 5000);
}
async function startViewer() {
  const bar = $('loadBar'), lbl = $('loadLbl');
  try {
    const data = await (await fetch('/hub/data/parts.json')).json();
    const { createViewer } = await import('./viewer.js');
    viewer = await createViewer({
      container: $('viewport'), canvas: $('robotCanvas'), data, reducedMotion: reduced,
      // The team's robot: the kit robot plus its guards, signs, hubs and wires, with rubber that looks like rubber.
      // Phones get the light copy of the robot that Play uses on phones, laptops the full 28-million-triangle one.
      lite: phone, addons: `/hub/play/model/${phone ? 'addons' : 'addons-full'}.glb.gz.bin`, rubber: true,
      dark: matchMedia('(prefers-color-scheme: dark)').matches,
      onProgress(phase, f) {
        if (phase === 'download') { bar.style.transform = `scaleX(${f})`; lbl.textContent = `Loading the robot, ${Math.round(f * 100)}%`; }
        else if (phase === 'unpack') lbl.textContent = 'Unpacking the 3D model';
        else if (phase === 'build') lbl.textContent = 'Building 418 parts';
      },
      onFirstFrame() { $('viewport').classList.add('is-live'); $('loader').classList.add('is-done'); if (pending) aim(pending); },
      onSelect: onPick,
      autoRotate: false,
    });
    window.__tourViewer = viewer;
  } catch (err) {
    console.error(err);
    bar.style.transform = 'scaleX(0)';
    lbl.textContent = '3D couldn’t start on this device. The picture is the same robot.';
    hint.remove(); // nothing to click on a picture
  }
}
const c = navigator.connection;
if (c && c.saveData && !phone) {
  $('loadLbl').innerHTML = 'Data Saver is on. <button class="btn soft pill sm" type="button" id="loadNow">Load the 3D robot (143 MB)</button>';
  $('loadNow').addEventListener('click', startViewer, { once: true });
} else if (window.requestIdleCallback) requestIdleCallback(startViewer, { timeout: 800 }); else setTimeout(startViewer, 50);

// Old links: #motor or #hubs:servo opens that stop (and the chapter); #learn/play goes to the game.
function fromHash(first) {
  const h = decodeURIComponent(location.hash.slice(1));
  const url = new URL(location.href), fromLesson = url.searchParams.has('lesson');
  if (fromLesson) {
    url.searchParams.delete('lesson');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }
  if (/^learn\/play/.test(h)) { location.replace('/play'); return; }
  const [k0, ch0] = h.split(':'), [k, ch] = (k0 && resolveDive(k0, ch0 || undefined)) || [k0, ch0], i = STOPS.findIndex((s) => s.d && s.d.key === k);
  if (i >= 0) { requestAnimationFrame(() => go(i)); if (ch || fromLesson) open(k, ch); } else if (first) activate(0);
}
addEventListener('hashchange', () => fromHash(false));
fromHash(true);
