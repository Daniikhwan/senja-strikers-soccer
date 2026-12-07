// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play,
// paused and full time.
//
// ?seed=N fixes the match. ?shot=start|play|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  EVENT_FULLTIME, EVENT_GOAL, EVENT_PASS, EVENT_SHOT, EVENT_STEAL, EVENT_TACKLE,
  PHASE_FULLTIME, PHASE_GOAL, PHASE_PLAY, PHASE_TITLE, createWorld,
} from './world.js';
import {
  ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_PASS, ACTION_RESTART,
  ACTION_SHOOT, ACTION_SWITCH, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
// Two streams from one seed: the match's own (so a seed always plays the same
// match) and the crowd's (so the stands never eat the match's numbers).
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas, createRandom(seed ^ 0x9e3779b9));
const audio = createAudio();
const input = createInput(canvas);

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) || '';
  } catch {
    return '';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function resultLine() {
  const s = world.state.score;
  return `Senja Strikers ${s.home}-${s.away} Teluk Titans`;
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    audio.unlock();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Kick off! Senja Strikers against Teluk Titans.');
  }

  function endMatch() {
    screen = SCREEN_OVER;
    const line = resultLine();
    if (line !== best) {
      best = line;
      saveBest(best);
    }
    announce(`Full time. ${line}.`);
  }

  function react(events) {
    if (events & EVENT_GOAL) {
      audio.cheer();
      audio.whistle(1);
      announce(`Goal! ${resultLine()}.`);
    }
    if (events & EVENT_PASS) audio.pass();
    if (events & EVENT_SHOT) audio.kick(0.9);
    if (events & (EVENT_TACKLE | EVENT_STEAL)) audio.tackle();
    if (events & EVENT_FULLTIME) {
      audio.whistle(3);
      endMatch();
    }
  }

  function handleActions(actions, click) {
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && (screen === SCREEN_OVER || screen === SCREEN_PLAY)) {
      startMatch();
      return;
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) startMatch();
      return;
    }
    if (screen === SCREEN_OVER) {
      if (actions & ACTION_CONFIRM) startMatch();
      return;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
      return;
    }
    if (screen === SCREEN_PAUSED && (actions & ACTION_CONFIRM)) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    // One-shot presses are taken once per frame and spent on the first step,
    // so a pass or shot is never counted twice in a slow frame.
    const actions = input.takeActions();
    const click = input.takeClick();
    handleActions(actions, click);
    if (screen === SCREEN_TITLE) {
      while (accumulator >= STEP) {
        world.step(STEP, null, null);
        accumulator -= STEP;
      }
    } else if (screen === SCREEN_PLAY) {
      let firstStep = true;
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        const events = world.step(STEP, {
          move: input.move(),
          sprint: input.sprinting(),
          pass: firstStep && Boolean(actions & ACTION_PASS),
          shoot: firstStep && Boolean(actions & ACTION_SHOOT),
          click: firstStep ? click : null,
          switch: firstStep && Boolean(actions & ACTION_SWITCH),
        }, null);
        react(events);
        firstStep = false;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // The world exposes its state for playtesting and debugging.
  window.__game = world;

  announce('Senja Strikers. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
