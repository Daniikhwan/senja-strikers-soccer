// Movement and collisions, with no rules and no drawing in it: players run with
// acceleration and friction, the ball rolls with friction and a height (z) for
// shots that rise and fall, and both stay inside the pitch except through a
// goal mouth, where a goal is scored. Pure functions over plain objects.

import { BALL, GOAL, PITCH, PLAYER } from './config.js';

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Move a player toward `dir` at up to `speed`, with acceleration and friction. */
export function movePlayer(player, dir, speed, dt) {
  player.vx += dir.x * PLAYER.accel * dt;
  player.vy += dir.y * PLAYER.accel * dt;
  const v = Math.hypot(player.vx, player.vy);
  const max = speed;
  if (v > max) {
    player.vx = (player.vx / v) * max;
    player.vy = (player.vy / v) * max;
  }
  if (dir.x === 0 && dir.y === 0) {
    const f = Math.max(0, 1 - 8 * dt);
    player.vx *= f;
    player.vy *= f;
  }
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  keepPlayerInPitch(player);
}

/** Keep a player inside the pitch (goalkeepers may step a little into the net). */
export function keepPlayerInPitch(player) {
  player.x = clamp(player.x, PITCH.x + PLAYER.radius, PITCH.x + PITCH.width - PLAYER.radius);
  player.y = clamp(player.y, PITCH.y + PLAYER.radius, PITCH.y + PITCH.height - PLAYER.radius);
}

/** Push two overlapping players apart so the pack never stacks. */
export function separatePlayers(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = PLAYER.radius * 2 - 2;
  if (d === 0 || d >= min) return;
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  keepPlayerInPitch(a);
  keepPlayerInPitch(b);
}

/**
 * Roll the free ball one step. Returns 'goal-home' when it crosses the away
 * goal line inside the mouth, 'goal-away' for the other end, or null.
 */
export function rollBall(ball, dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const f = Math.max(0, 1 - BALL.friction * dt);
  ball.vx *= f;
  ball.vy *= f;
  if (Math.hypot(ball.vx, ball.vy) < BALL.stopSpeed) {
    ball.vx = 0;
    ball.vy = 0;
  }
  // Height: a shot rises, then gravity pulls it back to the grass.
  if (ball.z > 0 || ball.vz !== 0) {
    ball.z += ball.vz * dt;
    ball.vz -= 520 * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }
  ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.02;

  const top = PITCH.y;
  const bottom = PITCH.y + PITCH.height;
  const left = PITCH.x;
  const right = PITCH.x + PITCH.width;
  const mouthTop = PITCH.y + PITCH.height / 2 - GOAL.mouth / 2;
  const mouthBottom = PITCH.y + PITCH.height / 2 + GOAL.mouth / 2;
  const inMouth = ball.y > mouthTop && ball.y < mouthBottom;

  if (ball.y < top + BALL.radius) { ball.y = top + BALL.radius; ball.vy = Math.abs(ball.vy) * 0.55; }
  if (ball.y > bottom - BALL.radius) { ball.y = bottom - BALL.radius; ball.vy = -Math.abs(ball.vy) * 0.55; }
  if (ball.x < left + BALL.radius) {
    // Low and in the mouth, the ball is over the line the moment its centre
    // passes it: a goal, never a ball stuck straddling the line.
    if (inMouth && ball.z < 34 && ball.x < left) return 'goal-away';
    if (inMouth && ball.z >= 34) {
      ball.x = left + BALL.radius;
      ball.vx = Math.abs(ball.vx) * 0.55;
    } else if (!inMouth) {
      ball.x = left + BALL.radius;
      ball.vx = Math.abs(ball.vx) * 0.55;
    }
    // In the mouth and low, the ball is already over the line: let it roll in.
  }
  if (ball.x > right - BALL.radius) {
    if (inMouth && ball.z < 34 && ball.x > right) return 'goal-home';
    if (inMouth && ball.z >= 34) {
      ball.x = right - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * 0.55;
    } else if (!inMouth) {
      ball.x = right - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * 0.55;
    }
  }
  return null;
}

/** Launch the ball from `from` toward `target` at `speed`, optionally rising. */
export function kickBall(ball, from, target, speed, rise) {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const d = Math.hypot(dx, dy) || 1;
  ball.x = from.x;
  ball.y = from.y;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = rise || 0;
  ball.z = 0;
  ball.owner = null;
  ball.lastTouch = from.team;
}
