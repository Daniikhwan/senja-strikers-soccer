// The match rules and state, with no drawing and no browser in it: the two
// squads, the ball, possession, passing, shooting, tackling, stamina, the
// clock, goals, kickoffs and full time. step() advances one fixed step and
// returns what happened as bit flags, so the caller can react (sound, banner)
// without the world knowing about screens. Nothing here allocates per step.

import {
  BALL, GOAL, GOAL_PAUSE, KICKOFF_COUNTDOWN, MATCH_SECONDS, PITCH, PITCH_CX,
  PITCH_CY, PLAYER, SQUAD, STEP, TEAMS, WIN_GOALS,
} from './config.js';
import { bestPassTarget, computeChasers, computePressers, decide, homeSpot } from './ai.js';
import { clamp, distance, kickBall, movePlayer, rollBall, separatePlayers } from './physics.js';

export const EVENT_GOAL = 1;
export const EVENT_KICKOFF = 2;
export const EVENT_FULLTIME = 4;
export const EVENT_PASS = 8;
export const EVENT_SHOT = 16;
export const EVENT_TACKLE = 32;
export const EVENT_STEAL = 64;

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_FULLTIME = 'fulltime';

function makePlayer(teamKey, slot) {
  const squad = SQUAD[slot];
  return {
    team: teamKey,
    teamAttacks: TEAMS[teamKey].attacks,
    slot,
    number: squad.number,
    role: squad.role,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    stamina: PLAYER.staminaMax,
    think: 0,
    tackleTimer: 0,
    holdTime: 0,
    controlled: false,
    faceX: TEAMS[teamKey].attacks,
    faceY: 0,
  };
}

function placeKickoff(state, kickingTeam) {
  for (const player of state.players) {
    const squad = SQUAD[player.slot];
    const spot = player.team === 'home' ? squad.home : squad.away;
    player.x = PITCH.x + spot[0] * PITCH.width;
    player.y = PITCH.y + spot[1] * PITCH.height;
    player.vx = 0;
    player.vy = 0;
    player.tackleTimer = 0;
    player.holdTime = 0;
  }
  // The kicking team's number 10 takes the ball at the centre spot.
  const taker = state.players.find((p) => p.team === kickingTeam && p.number === 10);
  taker.x = PITCH_CX - TEAMS[kickingTeam].attacks * 24;
  taker.y = PITCH_CY;
  state.ball.x = PITCH_CX;
  state.ball.y = PITCH_CY;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.vz = 0;
  state.ball.z = 0;
  state.ball.owner = taker;
  state.ball.lastTouch = kickingTeam;
  state.ballTrail.length = 0;
  state.kickoffTeam = kickingTeam;
  state.controlled = taker.team === 'home' ? taker : nearestHomeToBall(state);
  for (const player of state.players) player.controlled = player === state.controlled;
}

export function nearestHomeToBall(state) {
  let best = null;
  let bestD = Infinity;
  for (const player of state.players) {
    if (player.team !== 'home') continue;
    const d = distance(player, state.ball);
    if (d < bestD) {
      bestD = d;
      best = player;
    }
  }
  return best;
}

export function createWorld(random) {
  const players = [];
  for (const team of ['home', 'away']) {
    for (let slot = 0; slot < SQUAD.length; slot += 1) players.push(makePlayer(team, slot));
  }
  const ball = {
    x: PITCH_CX, y: PITCH_CY, z: 0, vx: 0, vy: 0, vz: 0, spin: 0,
    owner: null, lastTouch: 'home',
  };
  const state = {
    players,
    ball,
    ballTrail: [],
    random,
    score: { home: 0, away: 0 },
    clock: MATCH_SECONDS,
    phase: PHASE_TITLE,
    phaseTime: 0,
    kickoffTeam: 'home',
    controlled: players[3],
    goalScorer: null,
    lastEvent: '',
    pressers: { home: [], away: [] },
    chaser: { home: null, away: null },
    excitement: 0,
    attract: 0,
    shots: { home: 0, away: 0 },
    passes: { home: 0, away: 0 },
  };

  function reset() {
    state.score.home = 0;
    state.score.away = 0;
    state.clock = MATCH_SECONDS;
    state.phase = PHASE_COUNTDOWN;
    state.phaseTime = KICKOFF_COUNTDOWN;
    state.goalScorer = null;
    state.lastEvent = '';
    state.excitement = 0;
    state.shots.home = 0;
    state.shots.away = 0;
    state.passes.home = 0;
    state.passes.away = 0;
    for (const player of players) player.stamina = PLAYER.staminaMax;
    placeKickoff(state, 'home');
  }

  function startCountdown() {
    state.phase = PHASE_COUNTDOWN;
    state.phaseTime = KICKOFF_COUNTDOWN;
  }

  function doPass(player, target) {
    if (!target) return false;
    kickBall(ball, player, target, BALL.passSpeed, 0);
    state.passes[player.team] += 1;
    ball.receiver = target;
    return true;
  }

  function doShoot(player, target, power) {
    const goal = {
      x: player.teamAttacks === 1 ? PITCH.x + PITCH.width : PITCH.x,
      y: target ? target.y : PITCH_CY,
    };
    // No shot is perfect: a little seeded error, so some fly wide or off the post.
    goal.y += (random() - 0.5) * 30;
    kickBall(ball, player, goal, BALL.shotSpeed * (0.7 + power * 0.5), BALL.shotRise * power);
    state.shots[player.team] += 1;
    ball.receiver = null;
    return true;
  }

  /** The human's pass: toward the best teammate in the move direction, or the click. */
  function humanPass(player, move, clickPoint) {
    if (clickPoint) {
      let best = null;
      let bestScore = -Infinity;
      for (const mate of players) {
        if (mate.team !== 'home' || mate === player) continue;
        const d = distance(mate, clickPoint);
        const score = -d + (mate.x - player.x) * TEAMS.home.attacks * 0.3;
        if (score > bestScore) {
          bestScore = score;
          best = mate;
        }
      }
      return doPass(player, best || bestPassTarget(player, state));
    }
    if (move.x !== 0 || move.y !== 0) {
      let best = null;
      let bestScore = -Infinity;
      for (const mate of players) {
        if (mate.team !== 'home' || mate === player) continue;
        const dx = mate.x - player.x;
        const dy = mate.y - player.y;
        const d = Math.hypot(dx, dy) || 1;
        const align = (dx * move.x + dy * move.y) / d;
        if (align < 0.2) continue;
        const score = align * 200 - d * 0.3;
        if (score > bestScore) {
          bestScore = score;
          best = mate;
        }
      }
      if (best) return doPass(player, best);
    }
    return doPass(player, bestPassTarget(player, state));
  }

  function humanShoot(player, move) {
    const goal = {
      x: player.teamAttacks === 1 ? PITCH.x + PITCH.width : PITCH.x,
      y: PITCH_CY,
    };
    // Aim at the far corner, like the AI does; holding up/down steers the aim.
    const farSide = player.y < PITCH_CY ? 1 : -1;
    const aimY = clamp(
      PITCH_CY + (move.y !== 0 ? move.y * GOAL.mouth * 0.38 : farSide * GOAL.mouth * 0.38),
      PITCH_CY - GOAL.mouth / 2 + 12,
      PITCH_CY + GOAL.mouth / 2 - 12,
    );
    return doShoot(player, { x: goal.x, y: aimY }, 0.9);
  }

  /** Switch the human's control to `player`. */
  function setControlled(player) {
    if (!player || player.team !== 'home') return;
    for (const p of players) p.controlled = false;
    player.controlled = true;
    state.controlled = player;
  }

  function cycleControlled() {
    const mates = players.filter((p) => p.team === 'home');
    const index = mates.indexOf(state.controlled);
    setControlled(mates[(index + 1) % mates.length]);
  }

  /** The controlled player: input is { move, sprint, pass, shoot, click, switch }. */
  function stepControlled(input, dt) {
    const player = state.controlled;
    if (!player) return 0;
    let events = 0;
    if (player.settle > 0) player.settle = Math.max(0, player.settle - dt);
    const sprinting = input.sprint && player.stamina > 1 && (input.move.x !== 0 || input.move.y !== 0);
    const speed = sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    if (sprinting) player.stamina = Math.max(0, player.stamina - PLAYER.sprintDrain * dt);
    else player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
    movePlayer(player, input.move, speed, dt);
    if (input.move.x !== 0 || input.move.y !== 0) {
      const len = Math.hypot(input.move.x, input.move.y);
      player.faceX = input.move.x / len;
      player.faceY = input.move.y / len;
    }
    if (input.switch) cycleControlled();
    if (ball.owner === player) {
      if (input.pass || input.click) {
        if (humanPass(player, input.move, input.click)) events |= EVENT_PASS;
      } else if (input.shoot) {
        if (humanShoot(player, input.move)) events |= EVENT_SHOT;
      }
    }
    return events;
  }

  function stepAi(dt) {
    let events = 0;
    computePressers(state);
    computeChasers(state);
    for (const player of players) {
      if (player.controlled) continue;
      if (player.settle > 0) player.settle = Math.max(0, player.settle - dt);
      const decision = decide(player, state, dt);
      const sprinting = decision.sprint && player.stamina > 1;
      // The ball carrier dribbles a touch quicker than a chaser walks.
      const carrying = ball.owner === player;
      const speed = (sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed) * (carrying ? 1.1 : 1);
      if (sprinting) player.stamina = Math.max(0, player.stamina - PLAYER.sprintDrain * dt);
      else player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
      const mv = decision.move || { x: 0, y: 0 };
      const len = Math.hypot(mv.x, mv.y);
      if (len > 0.01) {
        movePlayer(player, { x: mv.x / Math.max(1, len), y: mv.y / Math.max(1, len) }, speed * Math.min(1, len), dt);
        player.faceX = mv.x / len;
        player.faceY = mv.y / len;
      } else {
        movePlayer(player, { x: 0, y: 0 }, 0, dt);
      }
      if (ball.owner === player) {
        if (decision.pass) {
          if (doPass(player, decision.pass)) events |= EVENT_PASS;
        } else if (decision.shoot) {
          if (doShoot(player, decision.shoot, decision.shoot.power || 0.8)) events |= EVENT_SHOT;
        }
      }
    }
    return events;
  }

  /** A defender standing on the carrier for a beat wins the ball. */
  function stepTackles(dt) {
    let events = 0;
    const carrier = ball.owner;
    if (!carrier) return events;
    for (const foe of players) {
      if (foe.team === carrier.team) continue;
      if (distance(foe, carrier) < PLAYER.radius * 2 + 4) {
        foe.tackleTimer += dt;
        if (foe.tackleTimer >= PLAYER.tackleTime) {
          foe.tackleTimer = 0;
          ball.owner = foe;
          ball.lastTouch = foe.team;
          ball.receiver = null;
          foe.settle = 0.6;
          state.lastEvent = 'tackle';
          events |= EVENT_TACKLE | EVENT_STEAL;
          if (foe.team === 'home') setControlled(foe);
          break;
        }
      } else {
        foe.tackleTimer = Math.max(0, foe.tackleTimer - dt * 2);
      }
    }
    return events;
  }

  /** A free ball is claimed by the first player close enough and slow enough.
   * The intended receiver traps a pass on contact, whatever its speed. A
   * diving keeper can also catch a fast ball on target. */
  function stepClaims() {
    if (ball.owner) return 0;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 320 && ball.z < 30) {
      for (const player of players) {
        if (player.role !== 'gk') continue;
        const ownGoalX = player.teamAttacks === 1 ? PITCH.x : PITCH.x + PITCH.width;
        const toward = player.teamAttacks === 1 ? ball.vx < 0 : ball.vx > 0;
        if (toward && Math.abs(ball.x - ownGoalX) < 220 && distance(player, ball) < 26) {
          ball.owner = player;
          ball.lastTouch = player.team;
          ball.receiver = null;
          player.settle = 0.6;
          player.holdTime = 0;
          state.lastEvent = 'save';
          return 0;
        }
      }
    }
    let best = null;
    let bestD = Infinity;
    for (const player of players) {
      const d = distance(player, ball);
      const isReceiver = ball.receiver === player;
      const reach = isReceiver ? BALL.controlRadius + 8 : BALL.controlRadius;
      if (d < reach && (isReceiver || speed < 320) && d < bestD) {
        bestD = d;
        best = player;
      }
    }
    if (!best) return 0;
    ball.owner = best;
    ball.lastTouch = best.team;
    ball.receiver = null;
    best.settle = 0.6;
    if (best.team === 'home') setControlled(best);
    return 0;
  }

  function stepBall(dt) {
    let events = 0;
    const carrier = ball.owner;
    if (carrier) {
      // Dribble: the ball rides just ahead of the carrier's facing.
      ball.x = carrier.x + carrier.faceX * BALL.dribbleGap;
      ball.y = carrier.y + carrier.faceY * BALL.dribbleGap;
      ball.z = 0;
      ball.vx = carrier.vx;
      ball.vy = carrier.vy;
    } else {
      const goal = rollBall(ball, dt);
      if (goal === 'goal-home' || goal === 'goal-away') {
        const scoring = goal === 'goal-home' ? 'home' : 'away';
        state.score[scoring] += 1;
        state.goalScorer = scoring;
        state.phase = PHASE_GOAL;
        state.phaseTime = GOAL_PAUSE;
        state.excitement = 1;
        state.lastEvent = 'goal';
        events |= EVENT_GOAL;
      }
    }
    // Trail for the motion blur on fast balls.
    state.ballTrail.push({ x: ball.x, y: ball.y, z: ball.z });
    if (state.ballTrail.length > 10) state.ballTrail.shift();
    return events;
  }

  function endMatch() {
    state.phase = PHASE_FULLTIME;
    state.phaseTime = 0;
    const home = state.score.home;
    const away = state.score.away;
    state.lastEvent = home > away ? 'win' : home < away ? 'lose' : 'draw';
  }

  /**
   * One fixed step. `input` is the human's input (ignored on the title screen).
   * Returns EVENT_* flags. The title screen idles the world behind the panel.
   */
  function step(dt, input, autopilot) {
    let events = 0;
    if (state.phase === PHASE_TITLE) {
      // Idle attract mode: the ball rolls gently, players hold formation.
      state.attract += dt;
      state.ball.x = PITCH_CX + Math.sin(state.attract * 0.5) * 30;
      state.ball.y = PITCH_CY + Math.cos(state.attract * 0.33) * 20;
      return events;
    }
    if (state.phase === PHASE_COUNTDOWN) {
      state.phaseTime -= dt;
      if (state.phaseTime <= 0) {
        state.phase = PHASE_PLAY;
        events |= EVENT_KICKOFF;
      }
      return events;
    }
    if (state.phase === PHASE_GOAL) {
      state.phaseTime -= dt;
      state.excitement = Math.max(0, state.excitement - dt * 0.35);
      if (state.phaseTime <= 0) {
        if (state.score.home >= WIN_GOALS || state.score.away >= WIN_GOALS) {
          endMatch();
          events |= EVENT_FULLTIME;
        } else {
          placeKickoff(state, state.goalScorer === 'home' ? 'away' : 'home');
          startCountdown();
          events |= EVENT_KICKOFF;
        }
      }
      return events;
    }
    if (state.phase === PHASE_FULLTIME) return events;

    // PHASE_PLAY
    state.clock = Math.max(0, state.clock - dt);
    state.excitement = Math.max(0, state.excitement - dt * 0.12);

    if (autopilot) events |= stepControlled(autopilot, dt);
    else if (input) events |= stepControlled(input, dt);
    events |= stepAi(dt);
    events |= stepTackles(dt);
    events |= stepClaims();
    events |= stepBall(dt);

    // Separate the pack so players never stack on one spot.
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) separatePlayers(players[i], players[j]);
    }

    if (state.clock <= 0 || state.score.home >= WIN_GOALS || state.score.away >= WIN_GOALS) {
      endMatch();
      events |= EVENT_FULLTIME;
    }
    return events;
  }

  reset();
  state.phase = PHASE_TITLE;
  return { state, reset, step, setControlled, cycleControlled };
}
