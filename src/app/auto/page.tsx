import { SPRITE } from '@/hub/shell';

export const metadata = {
  title: 'Kilowatt Chaos Auto tester',
  description: "Paste your FTC autonomous OpMode and watch team 37690's goBILDA StarterBot run it on the BIOBUZZ field.",
};
export const viewport = { width: 'device-width', initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: 'cover', themeColor: '#1C2120' };

const CSS = ['shell.css', 'play.css'];

// The Auto tester: the Play game's field and real CAD robot, with the code panel as the whole point of the page.
// Public like /play, no sign-in.
const BODY = `<div class="play-app" id="playApp"><div class="play" id="playHost"></div></div>`;

export default function AutoTester() {
  return (
    <>
      {CSS.map((f) => <link key={f} rel="stylesheet" href={`/hub/${f}`} precedence="default" />)}
      <div id="kwc-root" dangerouslySetInnerHTML={{ __html: SPRITE + BODY }} />
      <script type="module" src="/hub/play/auto.js" async />
    </>
  );
}
