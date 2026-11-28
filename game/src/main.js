// Skyseed's front door: it builds the game, the renderer and the HUD, wires the keyboard and mouse
// to the player, and runs one fixed-step simulation per frame. A debug query string stages the
// screenshot scenes (?shot=title|play|crystal|end&seed=4821); otherwise the title screen starts it.
import { Sound } from './audio.js';
import { STEP } from './config.js';
import { Game } from './game.js';
import { Hud } from './hud.js';
import { Renderer } from './renderer.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('view');
const hud = new Hud();
const sound = new Sound();
const game = new Game(canvas, hud, sound);
const renderer = new Renderer(canvas);

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 4821) >>> 0;

const input = { forward: false, back: false, left: false, right: false, jump: false };
const keys = new Set();

function readKeys() {
  input.forward = keys.has('KeyW') || keys.has('ArrowUp');
  input.back = keys.has('KeyS') || keys.has('ArrowDown');
  input.left = keys.has('KeyA') || keys.has('ArrowLeft');
  input.right = keys.has('KeyD') || keys.has('ArrowRight');
  input.jump = keys.has('Space');
}

/** Load an island and rebuild every chunk mesh around it. */
function loadIsland(nextSeed) {
  game.begin(nextSeed);
  renderer.meshWorld(game.world);
}

function requestLock() {
  if (shot) return;
  if (document.pointerLockElement === canvas) return;
  // Headless Chrome and an unfocused tab reject pointer lock; the pause screen covers that case.
  try {
    const request = canvas.requestPointerLock();
    if (request && typeof request.catch === 'function') request.catch(() => {});
  } catch {
    // no pointer lock available: the player can still click the canvas to try again
  }
}

function pause() {
  if (game.mode !== 'play') return;
  game.mode = 'paused';
  hud.setMode('paused');
  try {
    if (document.pointerLockElement) document.exitPointerLock();
  } catch {
    // already unlocked
  }
}

function playFresh() {
  const next = (Math.random() * 0xffffff) | 0;
  loadIsland(next);
  game.play();
  requestLock();
}

function resume() {
  sound.wake();
  game.play();
  requestLock();
}

game.onModeChange = (mode) => {
  try {
    if (mode !== 'play' && document.pointerLockElement) document.exitPointerLock();
  } catch {
    // already unlocked
  }
};

document.getElementById('play').addEventListener('click', resume);
document.getElementById('resume').addEventListener('click', resume);
document.getElementById('again').addEventListener('click', playFresh);
document.getElementById('pauseRestart').addEventListener('click', playFresh);
document.getElementById('endReroll').addEventListener('click', playFresh);
document.getElementById('reroll').addEventListener('click', () => {
  sound.wake();
  sound.click();
  loadIsland((Math.random() * 0xffffff) | 0);
});

canvas.addEventListener('mousedown', (event) => {
  if (shot) return;
  sound.wake();
  if (game.mode !== 'play') return;
  if (document.pointerLockElement !== canvas) {
    requestLock();
    return;
  }
  if (event.button === 0) game.mine();
  if (event.button === 2) game.place();
});
canvas.addEventListener('contextmenu', (event) => event.preventDefault());

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) return;
  if (game.mode === 'play' && !shot) pause();
});

document.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement !== canvas || game.mode !== 'play') return;
  game.player.look(event.movementX || 0, event.movementY || 0);
});

document.addEventListener('keydown', (event) => {
  if (shot) return;
  const code = event.code;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) event.preventDefault();
  keys.add(code);
  sound.wake();

  if (code === 'Enter' && game.mode === 'title') {
    resume();
    return;
  }
  if (code === 'KeyR' && !event.repeat) {
    playFresh();
    return;
  }
  if (code === 'Escape') {
    if (game.mode === 'play') pause();
    return;
  }
  if (code === 'KeyE' && !event.repeat && game.mode === 'play') {
    game.plantAtTarget();
    return;
  }
  if (code.startsWith('Digit')) {
    const index = Number(code.slice(5)) - 1;
    if (index >= 0 && index < 5) {
      game.slot = index;
      hud.select(index);
    }
  }
});

document.addEventListener('keyup', (event) => {
  keys.delete(event.code);
});

window.addEventListener('blur', () => {
  keys.clear();
});

// The screenshot scenes are staged by the game's own actions, then held still for the camera.
if (shot) {
  stageShot(shot, game);
  renderer.meshWorld(game.world);
  game.frozen = true;
} else {
  loadIsland(seed);
}

readKeys();
let last = performance.now();
let accumulator = 0;
let frames = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  readKeys();
  renderer.updateDirty(game.world);

  if (game.frozen) {
    game.animTime += dt;
    game.updateSky();
  } else if (game.mode === 'play') {
    accumulator = Math.min(accumulator + dt, STEP * 4);
    while (accumulator >= STEP) {
      game.update(STEP, input);
      accumulator -= STEP;
    }
  } else {
    game.animTime += dt;
    game.updateSky();
  }

  hud.update(game);
  renderer.render(game);

  frames += 1;
  if (shot && frames === 3) window.__shotReady = true;
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

window.__skyseed = { game, renderer, hud, sound };
