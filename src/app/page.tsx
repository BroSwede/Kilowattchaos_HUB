import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { hasMentor } from '@/lib/team';
import { isLearnOnly } from '@/lib/mode';
import { SPRITE } from '@/hub/shell';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Kilowatt Chaos: inside a robot',
  description: 'Fly around a real FTC robot, open up every part in 3D, then drive it on the BIOBUZZ field.',
};

const CSS = ['shell.css', 'zones.css', 'dive.css', 'tour.css', 'hero.css'];

// The learning site (HUB_MODE unset or "learn") is this one page: the real robot in 3D on one side, and a
// numbered tour of every explainer on the other. Scrolling (or arrow keys, or a gamepad) flies the camera to
// the part each stop is about. The stops are built by public/hub/tour.js from the explainer list.
// On top of it all sits the opener: a looping film of the same robot (public/hub/hero.js picks the wide or the tall cut).
const HERO = `<section class="hero" id="hero" aria-label="Kilowatt Chaos, FTC team 37690">
  <div class="hero-panel">
    <video class="hero-vid" id="heroVid" muted loop playsinline preload="none" aria-hidden="true" tabindex="-1"></video>
    <div class="hero-copy">
      <p class="hero-eye">FTC team 37690</p>
      <p class="hero-line">See inside every part of our robot. Then drive it.</p>
      <button class="btn pill hero-go" type="button" data-go="0">Meet the robot<svg class="i sm" aria-hidden="true"><use href="#i-arrow"/></svg></button>
    </div>
  </div>
</section>`;

const BODY = `<div class="tour" id="tour">
  <header class="tour-top">
    <a class="tour-brand" href="/"><span class="brand-mark"><svg class="i"><use href="#i-zap"/></svg></span><span>Kilowatt Chaos</span></a>
    <a class="btn primary pill tour-playbtn" href="/play"><svg class="i sm"><use href="#i-gamepad"/></svg>Play</a>
  </header>
  <div class="viewport tour-stage" id="viewport">
    <img class="poster" src="/hub/assets/poster.webp" alt="The goBILDA StarterBot" decoding="async">
    <canvas id="robotCanvas" tabindex="0" aria-label="3D model of the StarterBot. Drag to turn, scroll or pinch to zoom, click a part to jump to its stop."></canvas>
    <div class="loader glass" id="loader" role="status" aria-live="polite"><div class="bar"><span id="loadBar"></span></div><div class="lbl" id="loadLbl">Loading the robot, 0%</div></div>
    <div class="tour-now" id="tourNow" aria-hidden="true"></div>
  </div>
  <nav class="tour-rail" id="rail" aria-label="Stops"></nav>
  <main class="tour-steps" id="steps"></main>
</div>`;

export default async function Root() {
  if (isLearnOnly()) {
    return (
      <>
        {CSS.map((f) => <link key={f} rel="stylesheet" href={`/hub/${f}`} precedence="default" />)}
        <div id="kwc-root" dangerouslySetInnerHTML={{ __html: SPRITE + HERO + BODY }} />
        <script type="module" src="/hub/tour.js" async />
        <script type="module" src="/hub/hero.js" async />
      </>
    );
  }
  if (!(await hasMentor())) redirect('/setup');
  const u = await currentUser();
  if (!u) redirect('/login');
  redirect(u.status === 'active' ? '/hub' : '/pending');
}
