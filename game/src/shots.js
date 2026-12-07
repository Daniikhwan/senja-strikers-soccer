// The screenshot scenes behind ?shot=start|play|end. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, with the
// autopilot steering the home team (chase the ball, pass when pressed, shoot
// in range), so the frame is what a real match looks like and the same seed
// always gives the same frame. The play scene keeps simulating until at least
// one goal has been scored; the end scene plays a whole match to full time.

import { STEP } from './config.js';
import { EVENT_FULLTIME, EVENT_GOAL } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';
import { decide } from './ai.js';

const START_WAIT = 1.3;
const PLAY_MIN_SECONDS = 38;
const PLAY_MAX_SECONDS = 110;
const END_MAX_SECONDS = 300;

/**
 * The autopilot's input for the controlled player: the same brain the AI
 * teammates use, steering the human's player as if it were one of them.
 */
function autopilotInput(world) {
  const state = world.state;
  const player = state.controlled;
  if (!player || state.phase !== 'play') return { move: { x: 0, y: 0 }, sprint: false, pass: false, shoot: false, click: null, switch: false };
  const decision = decide(player, state, STEP);
  const move = decision.move || { x: 0, y: 0 };
  const len = Math.hypot(move.x, move.y);
  return {
    move: len > 0.01 ? { x: move.x / len, y: move.y / len } : { x: 0, y: 0 },
    sprint: decision.sprint,
    pass: Boolean(decision.pass),
    shoot: Boolean(decision.shoot),
    click: null,
    switch: false,
  };
}

/** Advance `seconds` of play (or until `stopAt` fires), driving the autopilot. */
function simulate(world, seconds, stopAt) {
  const steps = Math.round(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    const events = world.step(STEP, null, autopilotInput(world));
    if (stopAt && (events & stopAt)) return events;
  }
  return 0;
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start)
 * and return the screen to draw over it and the best result to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    // Kickoff: the countdown has just finished, both teams in formation, 0-0.
    simulate(world, START_WAIT);
    return { screen: SCREEN_PLAY, best: '' };
  }
  if (name === 'play') {
    // Mid-match: play until the score moves, at least PLAY_MIN_SECONDS in.
    simulate(world, PLAY_MIN_SECONDS);
    if (world.state.score.home === 0 && world.state.score.away === 0) {
      simulate(world, PLAY_MAX_SECONDS - PLAY_MIN_SECONDS, EVENT_GOAL);
    }
    return { screen: SCREEN_PLAY, best: '' };
  }
  // End: a whole match, to the final whistle, whatever the score.
  simulate(world, END_MAX_SECONDS, EVENT_FULLTIME);
  const home = world.state.score.home;
  const away = world.state.score.away;
  const best = home > away
    ? `Senja Strikers ${home}-${away} Teluk Titans`
    : home < away
      ? `Teluk Titans ${away}-${home} Senja Strikers`
      : `Senja Strikers ${home}-${away} Teluk Titans (draw)`;
  return { screen: SCREEN_OVER, best };
}
