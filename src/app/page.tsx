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
// Over it all, the first time the site is opened in a tab, plays the intro film (public/hub/hero.js). The small script
// hides it before the first paint when it has been seen, when the link points at a stop, or with "reduce motion" or
// Data Saver on; its timer is a safety net so a film that never loads cannot leave the page black.
const HERO = `<div class="intro" id="intro" aria-label="Kilowatt Chaos intro film">
  <video class="intro-vid" id="introVid" muted playsinline preload="auto" aria-hidden="true" tabindex="-1"></video>
  <button class="btn pill intro-play" id="introPlay" type="button" hidden><svg class="i sm" aria-hidden="true"><use href="#i-play"/></svg>Play the intro</button>
  <button class="btn pill intro-skip" id="introSkip" type="button">Skip intro</button>
</div>
<script>(function(){var e=document.getElementById('intro');try{if(sessionStorage.getItem('kwc-intro')||location.hash.length>1||matchMedia('(prefers-reduced-motion: reduce)').matches||(navigator.connection&&navigator.connection.saveData)){e.hidden=true;return}}catch(x){}setTimeout(function(){if(!window.__kwcIntro)e.hidden=true},7000)})()</script>`;

const BODY = `<div class="tour" id="tour">
  <header class="tour-top">
    <a class="tour-brand" href="/" aria-label="Kilowatt Chaos home"><span class="brand-mark"><svg class="i"><use href="#i-zap"/></svg></span><span>Kilowatt Chaos</span></a>
    <div class="tour-acts">
      <button class="btn pill tour-introbtn" id="introAgain" type="button"><svg class="i sm" aria-hidden="true"><use href="#i-reset"/></svg><span>Replay intro</span></button>
      <a class="btn primary pill tour-playbtn" href="/play"><svg class="i sm"><use href="#i-gamepad"/></svg>Play</a>
    </div>
  </header>
  <div class="viewport tour-stage" id="viewport">
    <img class="poster" src="/hub/assets/team-robot-poster.webp" alt="The Kilowatt Chaos robot with its 37690 team signs" decoding="async" fetchpriority="high">
    <canvas id="robotCanvas" tabindex="0" aria-label="3D model of the StarterBot. Drag to turn, scroll or pinch to zoom, click a part to jump to its stop."></canvas>
    <div class="loader glass" id="loader" role="status" aria-live="polite"><div class="bar"><span id="loadBar"></span></div><div class="lbl" id="loadLbl">Loading the robot, 0%</div></div>
    <div class="tour-now" id="tourNow" aria-hidden="true"></div>
  </div>
  <nav class="tour-rail" id="rail" aria-label="Stops"></nav>
  <main class="tour-steps" id="steps"><section class="tour-step tour-intro is-on" data-i="0">
    <div class="eyebrow">Kilowatt Chaos · FTC team 37690</div>
    <h1>Open up a robot</h1>
    <p class="lead">This is our robot: a goBILDA StarterBot with our guards, number signs, hubs and wires, every part from the real CAD. Scroll, use the arrow keys or a gamepad, and the camera flies to each part. Open any of them up to see how it works, in 3D.</p>
    <div class="tour-acts"><button class="btn primary pill" type="button" data-go="1">Start the tour<svg class="i sm" aria-hidden="true"><use href="#i-arrow"/></svg></button><a class="btn soft pill" href="/play"><svg class="i sm" aria-hidden="true"><use href="#i-gamepad"/></svg>Skip to driving it</a><a class="btn soft pill" href="/shot-lab">Pollen shot lab</a><a class="btn soft pill" href="/auto">Test your auto code</a></div>
  </section></main>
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
