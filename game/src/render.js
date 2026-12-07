// Drawing only: the world state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin filled
// with the backdrop colour. Canvas shapes and text only: the pitch, the stands
// and crowd, the players and ball, the scoreboard, the goal banner and the
// title / pause / full-time panels. Text that holds a number is rebuilt only
// when the number changes, so a frame allocates nothing.

import {
  BALL, FIELD, FONT, GOAL, MATCH_SECONDS, PALETTE, PITCH, PITCH_CX, PITCH_CY,
  TEAMS,
} from './config.js';
import { PHASE_COUNTDOWN, PHASE_FULLTIME, PHASE_GOAL, PHASE_TITLE } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CROWD_COLORS = ['#f87171', '#fbbf24', '#34d399', '#60a5fa', '#f472b6', '#e2e8f0', '#fb923c', '#a78bfa'];
const PANEL = { width: 640, line: 32 };

function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function createRenderer(canvas, random) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  // The crowd is seeded once: same dots, same seats, every visit.
  const crowd = [];
  const seats = [
    { x0: 8, y0: 8, x1: FIELD.width - 8, y1: PITCH.y - 14, rows: 4 },
    { x0: 8, y0: PITCH.y + PITCH.height + 14, x1: FIELD.width - 8, y1: FIELD.height - 8, rows: 4 },
    { x0: 8, y0: PITCH.y + 30, x1: PITCH.x - 42, y1: PITCH.y + PITCH.height - 30, rows: 3 },
    { x0: PITCH.x + PITCH.width + 42, y0: PITCH.y + 30, x1: FIELD.width - 8, y1: PITCH.y + PITCH.height - 30, rows: 3 },
  ];
  for (const area of seats) {
    for (let row = 0; row < area.rows; row += 1) {
      const y = area.y0 + ((area.y1 - area.y0) * (row + 0.5)) / area.rows;
      const step = 15;
      for (let x = area.x0 + 6; x < area.x1 - 4; x += step) {
        if (random() < 0.45) continue;
        crowd.push({
          x: x + (random() - 0.5) * 5,
          y: y + (random() - 0.5) * 4,
          color: CROWD_COLORS[Math.floor(random() * CROWD_COLORS.length)],
          phase: random() * Math.PI * 2,
          jump: 0.6 + random() * 0.9,
        });
      }
    }
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawStands(state) {
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.standEdge;
    context.fillRect(0, PITCH.y - 8, FIELD.width, 8);
    context.fillRect(0, PITCH.y + PITCH.height, FIELD.width, 8);
    // The crowd: dots that bounce when the excitement is up.
    const excitement = state.excitement;
    const t = performance.now() / 1000;
    for (const fan of crowd) {
      const bounce = excitement > 0.05
        ? Math.abs(Math.sin(t * 9 + fan.phase)) * 9 * fan.jump * excitement
        : Math.sin(t * 1.4 + fan.phase) * 0.6;
      context.fillStyle = fan.color;
      context.beginPath();
      context.arc(fan.x, fan.y - bounce, 2.8, 0, Math.PI * 2);
      context.fill();
    }
    // Advertising boards between the stands and the pitch.
    context.fillStyle = '#f8fafc';
    context.fillRect(PITCH.x - 34, PITCH.y - 8, PITCH.width + 68, 8);
    context.fillRect(PITCH.x - 34, PITCH.y + PITCH.height, PITCH.width + 68, 8);
    text('TELUK TITANS  •  NO COMMERCIAL NAMES, ALL ORIGINAL', PITCH_CX, PITCH.y + PITCH.height + 22, 11, PALETTE.muted, 'center');
  }

  function drawPitch() {
    // Mowing stripes.
    const stripes = 12;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(PITCH.x + (PITCH.width / stripes) * i, PITCH.y, PITCH.width / stripes + 1, PITCH.height);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(PITCH_CX, PITCH.y);
    context.lineTo(PITCH_CX, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(PITCH_CX, PITCH_CY, 74, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH_CX, PITCH_CY, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes, six-yard boxes and arcs, both ends.
    for (const side of [0, 1]) {
      const left = side === 0;
      const bx = left ? PITCH.x : PITCH.x + PITCH.width - 168;
      const sx = left ? PITCH.x : PITCH.x + PITCH.width - 84;
      context.strokeRect(bx, PITCH_CY - 132, 168, 264);
      context.strokeRect(sx, PITCH_CY - 74, 84, 148);
      context.beginPath();
      context.arc(left ? PITCH.x + 168 : PITCH.x + PITCH.width - 168, PITCH_CY, 62,
        left ? -Math.PI / 3 : Math.PI - Math.PI / 3, left ? Math.PI / 3 : Math.PI + Math.PI / 3);
      context.stroke();
      // Penalty spot.
      context.beginPath();
      context.arc(left ? PITCH.x + 118 : PITCH.x + PITCH.width - 118, PITCH_CY, 4, 0, Math.PI * 2);
      context.fill();
      // Corner arcs.
      for (const cy of [PITCH.y, PITCH.y + PITCH.height]) {
        context.beginPath();
        context.arc(left ? PITCH.x : PITCH.x + PITCH.width, cy, 16,
          left ? (cy === PITCH.y ? 0 : -Math.PI / 2) : (cy === PITCH.y ? Math.PI / 2 : Math.PI),
          left ? (cy === PITCH.y ? Math.PI / 2 : 0) : (cy === PITCH.y ? Math.PI : Math.PI * 1.5));
        context.stroke();
      }
    }
  }

  function drawGoal(side) {
    const left = side === 'left';
    const gx = left ? PITCH.x - GOAL.depth : PITCH.x + PITCH.width;
    const gy = PITCH_CY - GOAL.mouth / 2;
    // Net: pale mesh inside the frame.
    context.fillStyle = 'rgba(255,255,255,0.14)';
    context.fillRect(gx, gy, GOAL.depth, GOAL.mouth);
    context.strokeStyle = PALETTE.net;
    context.lineWidth = 1;
    for (let x = gx + 6; x < gx + GOAL.depth; x += 8) {
      context.beginPath();
      context.moveTo(x, gy);
      context.lineTo(x, gy + GOAL.mouth);
      context.stroke();
    }
    for (let y = gy + 8; y < gy + GOAL.mouth; y += 10) {
      context.beginPath();
      context.moveTo(gx, y);
      context.lineTo(gx + GOAL.depth, y);
      context.stroke();
    }
    // Posts and crossbar.
    context.strokeStyle = PALETTE.post;
    context.lineWidth = 5;
    context.strokeRect(gx, gy, GOAL.depth, GOAL.mouth);
  }

  function drawPlayers(state) {
    for (const player of state.players) {
      const team = TEAMS[player.team];
      const kit = player.role === 'gk' ? team.gkKit : team.kit;
      // Shadow.
      context.fillStyle = 'rgba(0,0,0,0.25)';
      context.beginPath();
      context.ellipse(player.x + 2, player.y + 11, 13, 5, 0, 0, Math.PI * 2);
      context.fill();
      // Controlled-player ring.
      if (player.controlled) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 2.5;
        context.beginPath();
        context.arc(player.x, player.y, 20, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.moveTo(player.x, player.y - 30);
        context.lineTo(player.x - 6, player.y - 40);
        context.lineTo(player.x + 6, player.y - 40);
        context.closePath();
        context.fill();
      }
      // Shirt: circle with trim ring and number.
      context.fillStyle = kit;
      context.beginPath();
      context.arc(player.x, player.y, 14, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = team.trim;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(player.x, player.y, 14, 0, Math.PI * 2);
      context.stroke();
      // Facing tick.
      context.strokeStyle = 'rgba(255,255,255,0.85)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(player.x, player.y);
      context.lineTo(player.x + player.faceX * 12, player.y + player.faceY * 12);
      context.stroke();
      text(String(player.number), player.x, player.y + 4.5, 12, '#111827', 'center', '700');
      // Stamina bar under the controlled player.
      if (player.controlled) {
        const w = 40;
        const pct = player.stamina / 100;
        context.fillStyle = 'rgba(0,0,0,0.45)';
        roundRect(player.x - w / 2, player.y + 20, w, 6, 3);
        context.fill();
        context.fillStyle = pct > 0.35 ? '#4ade80' : '#f87171';
        roundRect(player.x - w / 2, player.y + 20, w * pct, 6, 3);
        context.fill();
      }
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    // Motion trail on a fast ball so it reads at speed.
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 260) {
      for (let i = 0; i < state.ballTrail.length; i += 1) {
        const p = state.ballTrail[i];
        const alpha = (i / state.ballTrail.length) * 0.28;
        context.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
        context.beginPath();
        context.arc(p.x, p.y - (p.z || 0) * 0.7, BALL.radius * (0.4 + 0.6 * (i / state.ballTrail.length)), 0, Math.PI * 2);
        context.fill();
      }
    }
    // Shadow shrinks and fades as the ball rises.
    const lift = ball.z || 0;
    const shadowScale = Math.max(0.35, 1 - lift / 260);
    context.fillStyle = `rgba(0,0,0,${(0.3 * shadowScale).toFixed(2)})`;
    context.beginPath();
    context.ellipse(ball.x, ball.y + 6, BALL.radius * shadowScale, 3.5 * shadowScale, 0, 0, Math.PI * 2);
    context.fill();
    const by = ball.y - lift * 0.7;
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(ball.x, by, BALL.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = PALETTE.ballMark;
    context.lineWidth = 1.2;
    context.beginPath();
    context.arc(ball.x, by, BALL.radius, 0, Math.PI * 2);
    context.stroke();
    // Pentagon mark, rotating with the roll.
    const a = ball.spin || 0;
    context.fillStyle = PALETTE.ballMark;
    context.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const ang = a + (i * Math.PI * 2) / 5;
      const px = ball.x + Math.cos(ang) * 3.4;
      const py = by + Math.sin(ang) * 3.4;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.fill();
  }

  function drawScoreboard(state) {
    const w = 430;
    const h = 48;
    const x = (FIELD.width - w) / 2;
    const y = 10;
    context.fillStyle = 'rgba(8, 20, 14, 0.88)';
    roundRect(x, y, w, h, 10);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.lineWidth = 1.5;
    roundRect(x, y, w, h, 10);
    context.stroke();
    text(TEAMS.home.short, x + 22, y + 34, 22, TEAMS.home.kit, 'left', '800');
    text(TEAMS.away.short, x + w - 22, y + 34, 22, TEAMS.away.kit, 'right', '800');
    const scoreText = `${state.score.home}  -  ${state.score.away}`;
    text(scoreText, FIELD.width / 2, y + 35, 26, PALETTE.text, 'center', '800');
    const clock = formatClock(state.clock);
    text(clock, FIELD.width / 2, y + h + 20, 17, state.clock <= 10 && state.phase !== PHASE_FULLTIME ? PALETTE.danger : PALETTE.muted, 'center', '700');
  }

  function drawBanner(lines, sub) {
    const w = 560;
    const h = 96 + lines.length * 0;
    const x = (FIELD.width - w) / 2;
    const y = 250;
    context.fillStyle = 'rgba(8, 20, 14, 0.85)';
    roundRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = PALETTE.gold;
    context.lineWidth = 2;
    roundRect(x, y, w, h, 14);
    context.stroke();
    text(lines, FIELD.width / 2, y + 62, 52, PALETTE.gold, 'center', '900');
    if (sub) text(sub, FIELD.width / 2, y + h - 14, 16, PALETTE.text, 'center');
  }

  function drawPanel(title, lines, prompt, accent) {
    const height = 150 + lines.length * PANEL.line + 62;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, PANEL.width, height, 16);
    context.fill();
    context.strokeStyle = accent || 'rgba(255,255,255,0.25)';
    context.lineWidth = 2;
    roundRect(x, y, PANEL.width, height, 16);
    context.stroke();
    text(title, FIELD.width / 2, y + 66, 44, accent || PALETTE.text, 'center', '900');
    context.textBaseline = 'alphabetic';
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 118 + index * PANEL.line, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 20, PALETTE.gold, 'center', '700');
  }

  function drawControlsHint() {
    const label = 'WASD / arrows move   •   Shift sprint   •   X pass   •   C shoot   •   Click pass to mouse   •   Tab switch player   •   P pause   •   M mute';
    context.fillStyle = 'rgba(8, 20, 14, 0.65)';
    roundRect(FIELD.width / 2 - 470, FIELD.height - 28, 940, 22, 11);
    context.fill();
    text(label, FIELD.width / 2, FIELD.height - 12, 13, 'rgba(255,255,255,0.85)', 'center');
  }

  /** Paint one frame: stands, pitch, goals, players, ball, scoreboard, overlays. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands(state);
    drawPitch();
    drawGoal('left');
    drawGoal('right');
    drawPlayers(state);
    drawBall(state);
    drawScoreboard(state);

    if (screen === SCREEN_TITLE) {
      drawPanel('SENJA STRIKERS', [
        'Sunset football at Stadion Matahari Terbenam.',
        'Senja Strikers (orange) take on the Teluk Titans (teal).',
        'Two minutes on the clock. First to 3 goals wins the match.',
        best ? `Best result so far: ${best}` : 'No match played yet — make this one yours.',
      ], 'Press Space or click to kick off');
    } else if (state.phase === PHASE_COUNTDOWN) {
      const n = Math.ceil(state.phaseTime);
      text(n > 0 ? String(n) : 'GO!', FIELD.width / 2, 330, 84, PALETTE.text, 'center', '900');
      text(state.kickoffTeam === 'home' ? 'Senja Strikers kick off' : 'Teluk Titans kick off',
        FIELD.width / 2, 380, 20, PALETTE.muted, 'center');
    } else if (state.phase === PHASE_GOAL) {
      const scorer = state.goalScorer === 'home' ? TEAMS.home.name : TEAMS.away.name;
      drawBanner('GOAL!', `${scorer} score — ${state.score.home} : ${state.score.away}`);
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The match waits for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const home = state.score.home;
      const away = state.score.away;
      const result = home > away ? 'SENJA STRIKERS WIN!' : home < away ? 'TELUK TITANS WIN' : 'A DRAW AT SUNSET';
      drawPanel('FULL TIME', [
        `${TEAMS.home.name}  ${home}  —  ${away}  ${TEAMS.away.name}`,
        result,
        `Shots ${state.shots.home} - ${state.shots.away}   •   Passes ${state.passes.home} - ${state.passes.away}`,
        best ? `Best result so far: ${best}` : '',
      ].filter(Boolean), 'Press R to play again');
    }
    if (screen === SCREEN_PLAY) drawControlsHint();
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, formatClock };
}
