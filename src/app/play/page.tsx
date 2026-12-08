import { SPRITE } from '@/hub/shell';

export const metadata = {
  title: 'Kilowatt Chaos Play',
  description: 'Drive a goBILDA StarterBot on the BIOBUZZ field: pick up POLLEN, score in the HIVE, tour every part.',
};
export const viewport = { width: 'device-width', initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: 'cover', themeColor: '#1C2120' };

const CSS = ['shell.css', 'play.css'];

// The Play game on its own page: the whole screen, nothing else from the hub running beside it, so it stays
// smooth on phones and laptops. Public like /robot-lab, no sign-in. The hub's Learn > Play shows the same game.
const BODY = `<div class="play-app" id="playApp"><div class="play" id="playHost"></div><div class="play-rotate">Turn your phone sideways for the best view</div></div>`;

export default function Play() {
  return (
    <>
      {CSS.map((f) => <link key={f} rel="stylesheet" href={`/hub/${f}`} precedence="default" />)}
      <div id="kwc-root" dangerouslySetInnerHTML={{ __html: SPRITE + BODY }} />
      <script type="module" src="/hub/play/page.js" async />
    </>
  );
}
