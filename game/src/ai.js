// Team intelligence: where each AI player runs, when the carrier dribbles,
// passes or shoots, how defenders press and tackle, and how the goalkeeper
// tracks the ball. The same brain steers the human team's autopilot for the
// screenshot scenes. Decisions are throttled per player so the shape of play
// stays readable instead of twitchy.

import { BALL, GOAL, PITCH, PITCH_CX, PITCH_CY, PLAYER, SQUAD, TEAMS } from './config.js';
import { clamp, distance } from './physics.js';

function goalCentre(team) {
  const x = team.attacks === 1 ? PITCH.x + PITCH.width : PITCH.x;
  return { x, y: PITCH_CY };
}

function ownGoalCentre(team) {
  const x = team.attacks === 1 ? PITCH.x : PITCH.x + PITCH.width;
  return { x, y: PITCH_CY };
}

/** The spot a player holds when play is settled: formation, shifted toward the ball. */
export function homeSpot(player, ball) {
  const squad = SQUAD[player.slot];
  const base = player.team === 'home' ? squad.home : squad.away;
  const shift = clamp((ball.x - PITCH_CX) / PITCH.width, -1, 1) * 0.14;
  const x = PITCH.x + (base[0] + shift * player.teamAttacks) * PITCH.width;
  const y = PITCH.y + base[1] * PITCH.height + (ball.y - PITCH_CY) * 0.12;
  return { x, y };
}

/** Steer `player` toward `target` at up to `speed`; returns the move vector. */
export function steerToward(player, target, speed) {
  const dx = target.x - player.x;
  const dy = target.y - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 6) return { x: 0, y: 0, arrived: true };
  const s = Math.min(speed, d * 6);
  return { x: (dx / d) * (s / PLAYER.walkSpeed), y: (dy / d) * (s / PLAYER.walkSpeed), arrived: false };
}

/**
 * One AI decision for `player` this step. Returns { move, sprint, pass, shoot }
 * where pass/shoot are targets (or null). `state` is the world state.
 */
export function decide(player, state, dt) {
  const ball = state.ball;
  const myTeam = TEAMS[player.team];
  const carrier = ball.owner;
  const weHaveIt = carrier && carrier.team === player.team;
  const theyHaveIt = carrier && carrier.team !== player.team;
  const out = { move: { x: 0, y: 0 }, sprint: false, pass: null, shoot: null };

  player.think -= dt;
  if (player.role === 'gk') return decideKeeper(player, state, out);

  if (carrier === player) {
    return decideCarrier(player, state, out);
  }

  if (weHaveIt) {
    // Off the ball: push up into space ahead of the carrier, goal-side.
    const spot = homeSpot(player, ball);
    const ahead = { x: spot.x + myTeam.attacks * 70, y: spot.y };
    const steer = steerToward(player, ahead, PLAYER.walkSpeed);
    out.move = { x: steer.x, y: steer.y };
    return out;
  }

  if (theyHaveIt) {
    // Press: the nearest outfielder chases at full pace; the second presses
    // at walking pace so the carrier can still shape a move.
    const pressers = state.pressers[player.team];
    if (pressers && pressers.includes(player)) {
      const lead = pressers[0] === player;
      const steer = steerToward(player, carrier, lead ? PLAYER.sprintSpeed : PLAYER.walkSpeed);
      out.move = { x: steer.x, y: steer.y };
      out.sprint = lead && distance(player, carrier) > 90;
    } else {
      const spot = homeSpot(player, ball);
      const goalSide = { x: spot.x - myTeam.attacks * 40, y: spot.y };
      const steer = steerToward(player, goalSide, PLAYER.walkSpeed);
      out.move = { x: steer.x, y: steer.y };
    }
    return out;
  }

  // Loose ball: the nearest outfielder chases it; the rest hold shape.
  const chaser = state.chaser[player.team];
  if (chaser === player) {
    const steer = steerToward(player, ball, PLAYER.sprintSpeed);
    out.move = { x: steer.x, y: steer.y };
    out.sprint = distance(player, ball) > 120;
  } else {
    const spot = homeSpot(player, ball);
    const steer = steerToward(player, spot, PLAYER.walkSpeed);
    out.move = { x: steer.x, y: steer.y };
  }
  return out;
}

function decideCarrier(player, state, out) {
  const ball = state.ball;
  const myTeam = TEAMS[player.team];
  const goal = goalCentre(myTeam);
  const distGoal = distance(player, goal);
  const nearestFoe = nearestOpponent(player, state);
  const pressure = nearestFoe ? distance(player, nearestFoe) : 999;
  const random = state.random || Math.random;

  if (player.think > 0) {
    // Between decisions: dribble straight at the goal.
    const steer = steerToward(player, goal, PLAYER.walkSpeed);
    out.move = { x: steer.x, y: steer.y };
    return out;
  }
  player.think = 0.15 + random() * 0.1;

  if (distGoal < 340 && Math.abs(player.y - PITCH_CY) < GOAL.mouth * 1.5) {
    // In range: shoot at the far corner.
    const farY = player.y < PITCH_CY ? PITCH_CY + GOAL.mouth * 0.38 : PITCH_CY - GOAL.mouth * 0.38;
    out.shoot = { x: goal.x, y: farY, power: 0.75 + Math.min(0.25, (340 - distGoal) / 500) };
    return out;
  }
  if (pressure < 45 && (player.settle || 0) <= 0) {
    // Really pressed, first touch settled: pass to the most open teammate.
    const mate = bestPassTarget(player, state);
    if (mate) {
      out.pass = mate;
      return out;
    }
  }
  // Dribble: toward the goal, bending away from the nearest defender.
  // With room ahead, sprint past them instead of passing.
  let tx = goal.x;
  let ty = goal.y + (player.y < PITCH_CY ? 40 : -40);
  if (nearestFoe && pressure < 150) {
    ty += player.y < nearestFoe.y ? -70 : 70;
  }
  const steer = steerToward(player, { x: tx, y: ty }, PLAYER.walkSpeed);
  out.move = { x: steer.x, y: steer.y };
  out.sprint = pressure < 130 && distGoal > 200;
  return out;
}

function decideKeeper(player, state, out) {
  const ball = state.ball;
  const own = ownGoalCentre(TEAMS[player.team]);
  const distBall = distance(player, ball);
  const goalLineX = own.x + (TEAMS[player.team].attacks === 1 ? 26 : -26);

  if (ball.owner === player) {
    // Caught it: punt up the pitch to a forward after a beat.
    player.holdTime = (player.holdTime || 0) + 1 / 60;
    if (player.holdTime > 0.7) {
      const forwards = state.players.filter((p) => p.team === player.team && p.role === 'fw');
      const target = forwards.length > 0 ? forwards[0] : null;
      if (target) {
        out.pass = target;
        player.holdTime = 0;
        return out;
      }
    }
    return out;
  }

  if (!ball.owner && distBall < 220 && Math.abs(ball.x - own.x) < 260) {
    // A loose ball near the box: come and claim it.
    const steer = steerToward(player, ball, PLAYER.sprintSpeed);
    out.move = { x: steer.x, y: steer.y };
    out.sprint = true;
    return out;
  }

  // A shot is flying at the goal: dive for where it will cross the line.
  const ballSpeed = Math.hypot(ball.vx, ball.vy);
  const towardUs = TEAMS[player.team].attacks === 1 ? ball.vx < 0 : ball.vx > 0;
  if (!ball.owner && ballSpeed > 380 && towardUs && Math.abs(ball.x - own.x) < 460) {
    const timeToLine = Math.abs(own.x - ball.x) / Math.abs(ball.vx || 1);
    const predY = clamp(ball.y + ball.vy * timeToLine, PITCH_CY - GOAL.mouth / 2 - 6, PITCH_CY + GOAL.mouth / 2 + 6);
    const steer = steerToward(player, { x: goalLineX, y: predY }, 345);
    out.move = { x: steer.x, y: steer.y };
    out.sprint = true;
    return out;
  }

  // Hold the line: shuffle across it tracking the ball, a step out when it
  // nears. The keeper splits the difference between the ball and the centre
  // of the goal, so a shot at the far corner can still beat them.
  const trackY = clamp((ball.y + PITCH_CY) / 2, PITCH_CY - GOAL.mouth / 2, PITCH_CY + GOAL.mouth / 2);
  const stepOut = clamp(320 - Math.abs(ball.x - own.x), 0, 120) * 0.28;
  const spot = {
    x: goalLineX + (TEAMS[player.team].attacks === 1 ? stepOut : -stepOut),
    y: trackY,
  };
  const steer = steerToward(player, spot, PLAYER.walkSpeed);
  out.move = { x: steer.x, y: steer.y };
  return out;
}

export function nearestOpponent(player, state) {
  let best = null;
  let bestD = Infinity;
  for (const other of state.players) {
    if (other.team === player.team) continue;
    const d = distance(player, other);
    if (d < bestD) {
      bestD = d;
      best = other;
    }
  }
  return best;
}

/** The teammate furthest up the pitch with the clearest lane from `player`. */
export function bestPassTarget(player, state) {
  const myTeam = TEAMS[player.team];
  let best = null;
  let bestScore = -Infinity;
  for (const mate of state.players) {
    if (mate.team !== player.team || mate === player) continue;
    const forward = (mate.x - player.x) * myTeam.attacks;
    const d = distance(player, mate);
    if (d < 40 || d > 520) continue;
    let lane = 0;
    for (const foe of state.players) {
      if (foe.team === player.team) continue;
      const fd = distance(foe, { x: (player.x + mate.x) / 2, y: (player.y + mate.y) / 2 });
      if (fd < 55) lane -= 1;
    }
    const score = forward * 1.2 - d * 0.35 + lane * 60 + (mate.role === 'fw' ? 40 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** The two nearest outfielders of each team to the ball carrier (recomputed). */
export function computePressers(state) {
  for (const team of ['home', 'away']) {
    const carrier = state.ball.owner;
    if (!carrier || carrier.team === team) {
      state.pressers[team] = [];
      continue;
    }
    const outfield = state.players
      .filter((p) => p.team === team && p.role !== 'gk')
      .sort((a, b) => distance(a, carrier) - distance(b, carrier));
    state.pressers[team] = outfield.slice(0, 2);
  }
}

/** The nearest outfielder of each team to a loose ball (recomputed). */
export function computeChasers(state) {
  for (const team of ['home', 'away']) {
    const outfield = state.players
      .filter((p) => p.team === team && p.role !== 'gk')
      .sort((a, b) => distance(a, state.ball) - distance(b, state.ball));
    state.chaser[team] = outfield[0] || null;
  }
}
