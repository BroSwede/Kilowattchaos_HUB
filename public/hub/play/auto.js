// /auto: the Auto tester. The Play game mounted with { tester: true }: a clean BIOBUZZ field, our StarterBot at a
// start pose, and the code panel where students paste their autonomous OpMode.
import { mountGame } from './game.js';

const app = document.getElementById('playApp');
const touch = matchMedia('(pointer: coarse)').matches;
app.classList.toggle('is-touch', touch);
document.documentElement.style.background = 'var(--stage-lo)';
const game = mountGame(document.getElementById('playHost'), { standalone: true, tester: true, noIntro: true, info: false });
window.__play = game;
