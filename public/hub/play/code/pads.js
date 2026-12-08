// gamepad1 and gamepad2 for the code panel, with the names FTC code uses. Real controllers come from the browser
// (the first two it sees); the keyboard and the touch sticks are added to gamepad1 so a laptop or phone works too.
const BUTTONS = [['a', 'cross'], ['b', 'circle'], ['x', 'square'], ['y', 'triangle'], ['left_bumper'], ['right_bumper'], null, null,
  ['back', 'share'], ['start', 'options'], ['left_stick_button'], ['right_stick_button'], ['dpad_up'], ['dpad_down'], ['dpad_left'], ['dpad_right'], ['guide', 'ps'], ['touchpad']];
const dz = (v) => (Math.abs(v) < 0.06 ? 0 : v);

/** Keyboard keys that stand in for gamepad1 while a program runs. */
export const KEYMAP = {
  KeyW: ['left_stick_y', -1], KeyS: ['left_stick_y', 1], KeyA: ['left_stick_x', -1], KeyD: ['left_stick_x', 1],
  ArrowUp: ['right_stick_y', -1], ArrowDown: ['right_stick_y', 1], ArrowLeft: ['right_stick_x', -1], ArrowRight: ['right_stick_x', 1],
  Space: ['a'], KeyB: ['b'], KeyX: ['x'], KeyY: ['y'], KeyQ: ['left_bumper'], KeyE: ['right_bumper'], KeyF: ['left_trigger', 1], KeyR: ['right_trigger', 1],
  KeyI: ['dpad_up'], KeyK: ['dpad_down'], KeyJ: ['dpad_left'], KeyL: ['dpad_right'], Enter: ['start'], Backspace: ['back'],
};
export const PAD_KEYS = new Set(Object.keys(KEYMAP));
export const KEY_HELP = 'W A S D left stick, arrow keys right stick, Space A, B X Y, Q E bumpers, F R triggers, I J K L d-pad';

function fromBrowser(p) {
  const g = { left_stick_x: dz(p.axes[0] || 0), left_stick_y: dz(p.axes[1] || 0), right_stick_x: dz(p.axes[2] || 0), right_stick_y: dz(p.axes[3] || 0) };
  g.left_trigger = p.buttons[6] ? p.buttons[6].value : 0; g.right_trigger = p.buttons[7] ? p.buttons[7].value : 0;
  BUTTONS.forEach((names, i) => { if (names && p.buttons[i] && p.buttons[i].pressed) for (const n of names) g[n] = true; });
  return g;
}
const add = (g, k, v) => { g[k] = Math.max(-1, Math.min(1, (g[k] || 0) + v)); };

/** keys: the Set of key codes held down. touch: { move: {x, y}, turn: {x}, a, aim } from the on-screen sticks, or null. */
export function readFtcPads(keys, touch) {
  const list = (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter((p) => p && p.connected);
  const g1 = list[0] ? fromBrowser(list[0]) : {}, g2 = list[1] ? fromBrowser(list[1]) : {};
  if (touch) {
    for (const code of keys) { const m = KEYMAP[code]; if (!m) continue; if (m.length === 2) add(g1, m[0], m[1]); else { g1[m[0]] = true; if (m[0] === 'a') g1.cross = true; } }
    // on-screen sticks: up on the stick is negative, like a real controller
    if (touch.move.x || touch.move.y) { add(g1, 'left_stick_x', touch.move.x); add(g1, 'left_stick_y', -touch.move.y); }
    if (touch.turn.x) add(g1, 'right_stick_x', touch.turn.x);
    if (touch.a) { g1.a = true; g1.cross = true; }
    if (touch.aim) g1.left_trigger = 1;
  }
  return { g1, g2, count: list.length };
}
