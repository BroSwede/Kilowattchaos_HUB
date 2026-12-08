// /play: the game alone on the whole screen. The tour's "Go deeper" opens the explainer on Robot Lab.
import { mountGame } from './game.js';

const app = document.getElementById('playApp');
const touch = matchMedia('(pointer: coarse)').matches;
app.classList.toggle('is-touch', touch);
document.documentElement.style.background = 'var(--stage-lo)';
const game = mountGame(document.getElementById('playHost'), {
  standalone: true,
  info: !touch,
  onDive: (id) => window.open(`/robot-lab#${String(id).split(':')[0]}`, '_blank', 'noopener'),
});
window.__play = game;
