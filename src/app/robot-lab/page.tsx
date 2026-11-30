import { SPRITE } from '@/hub/shell';

export const metadata = {
  title: 'Kilowatt Chaos Robot Lab',
  description: 'A free 3D robot course for any FTC team: how the parts are made and how they work, with missions that end at your own robot.',
};

const CSS = ['shell.css', 'zones.css', 'dive.css', 'lab.css'];

// Public, no sign-in: the robot explainers on their own page to share with the team, families and any other FTC team.
// /trails is the short link to hand to another team (next.config.ts sends it to the Trails section here).
// It reads the same topic list as the hub (public/hub/dive/index.js), so new dives show up here automatically.
// The trails (public/hub/dive/trails.js) come first: the same course as Learn, Trails in the hub, with progress kept on the device.
const BODY = `<div class="page"><div class="frame lab-frame">
  <div class="topbar">
    <div class="tab">
      <span class="logo" aria-hidden="true"><svg class="i lg"><use href="#i-zap"/></svg></span>
      <h1 class="zone-title">Robot Lab</h1>
    </div>
  </div>
  <div class="app lab-app">
    <header class="lab-hero">
      <div class="eyebrow">Kilowatt Chaos · FTC team 37690</div>
      <h2 class="hello">Open up our robot</h2>
      <p class="lead">Our goBILDA StarterBot in 3D. Click any part to see what it does and open its explainer. Then take the trails: five routes through the robot, each mission ending with a job on the real one. Checklists and a rules review are at the bottom.</p>
      <p class="lead">Made by our team, free for every FTC team. No account, and nothing you type leaves your device.</p>
    </header>
    <section class="lab-robot" aria-labelledby="labRobotH">
      <div class="lab-sec-head"><h3 class="card-title" id="labRobotH">Click a part to learn about it</h3><span class="cap">The real robot, every one of its 418 parts</span></div>
      <div class="viewport lab-view" id="viewport">
        <img class="poster" src="/hub/assets/poster.webp" alt="The goBILDA StarterBot, seen from the front left" decoding="async">
        <canvas id="robotCanvas" tabindex="0" aria-label="3D model of our robot. Drag to turn, scroll or pinch to zoom, click a part to learn about it."></canvas>
        <div class="loader glass" id="loader" role="status" aria-live="polite"><div class="bar"><span id="loadBar"></span></div><div class="lbl" id="loadLbl">Loading the robot, 0%</div></div>
        <button class="icon-btn lab-reset" type="button" id="resetBtn" aria-label="Reset view" title="Reset view"><svg class="i"><use href="#i-reset"/></svg></button>
        <aside class="lab-card-part" id="partCard" hidden aria-live="polite">
          <button class="icon-btn sm lab-x" type="button" id="partClose" aria-label="Close"><svg class="i"><use href="#i-x"/></svg></button>
          <div class="eyebrow" id="partSys"></div>
          <h4 id="partName"></h4>
          <p id="partText"></p>
          <button class="btn primary pill sm" type="button" id="partDive" hidden></button>
        </aside>
      </div>
      <div class="lab-chips" id="partChips"></div>
      <p class="cap">It's a big download (about 143 MB), so use Wi-Fi on a phone. Drag to turn, scroll or pinch to zoom.</p>
    </section>
    <section class="lab-sec" id="trails" aria-labelledby="labTrailsH">
      <div class="lab-sec-head"><h3 class="card-title" id="labTrailsH">Trails</h3><span class="cap">Guess, play, check, then one job on your own robot</span></div>
      <details class="lab-coach">
        <summary>Coaching a team? How to run the trails</summary>
        <ul>
          <li><b>Any robot works.</b> The screen shows the goBILDA StarterBot. Pick "Our own design" below and the jobs at the robot are worded for whatever your team built.</li>
          <li><b>Screen first, robot second.</b> A mission is about ten minutes on a screen, alone or in pairs, at home or at a meeting. Its robot job is about ten more at the bench.</li>
          <li><b>Start each meeting with "Robot jobs waiting".</b> It lists what each student is ready to do at the robot. Ask a teammate to watch, so two people learn it.</li>
          <li><b>Close each trail with its team test.</b> Everyone at the robot, one set of numbers. "Copy what we measured" gives you the numbers as text for your engineering notebook or portfolio.</li>
          <li><b>Progress stays on one device.</b> Use the same laptop or tablet for the team, or let each student keep their own.</li>
          <li><b>Send another team here:</b> <span class="lab-link">kilowatt-chaos.vercel.app/trails</span></li>
        </ul>
      </details>
      <div id="labTrails"></div>
    </section>
    <div class="lab-sec-head lab-all"><h3 class="card-title">Every explainer</h3><span class="cap">Open any of them, in any order</span></div>
    <div class="lab-levels" id="labLevels"></div>
    <section class="lab-rules" aria-labelledby="labRulesH">
      <div class="lab-sec-head"><h3 class="card-title" id="labRulesH">Review and checklists</h3><span class="cap">Come back here before an event. The official manual always wins.</span></div>
      <div id="labRules"></div>
    </section>
    <p class="cap lab-foot">Made by Kilowatt Chaos, FTC team 37690, for our team, our families and any team that wants it.</p>
  </div>
</div></div>`;

export default function RobotLab() {
  return (
    <>
      {CSS.map((f) => <link key={f} rel="stylesheet" href={`/hub/${f}`} precedence="default" />)}
      <div id="kwc-root" dangerouslySetInnerHTML={{ __html: SPRITE + BODY }} />
      <script type="module" src="/hub/lab.js" async />
    </>
  );
}
