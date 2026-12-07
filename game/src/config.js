// Every tuning number, colour and team in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below
// depends on the screen size. All names, kits and clubs are invented here.

export const FIELD = { width: 1280, height: 720 };

/** The striped pitch inside the stands. Goals sit on its left and right edges. */
export const PITCH = { x: 118, y: 104, width: 1044, height: 512 };
export const PITCH_CX = PITCH.x + PITCH.width / 2;
export const PITCH_CY = PITCH.y + PITCH.height / 2;

/** Goal mouth height and how far the net sticks out past the pitch line. */
export const GOAL = { mouth: 148, depth: 30 };

/** The simulation's fixed step, in seconds: 60 updates a second. */
export const STEP = 1 / 60;

/** A match lasts two minutes; first to three goals ends it early. */
export const MATCH_SECONDS = 120;
export const WIN_GOALS = 3;

/** How long the goal celebration holds play, and the kickoff countdown. */
export const GOAL_PAUSE = 2.6;
export const KICKOFF_COUNTDOWN = 1.2;

export const PLAYER = {
  radius: 14,
  walkSpeed: 215,
  sprintSpeed: 325,
  accel: 1500,
  staminaMax: 100,
  sprintDrain: 34,
  staminaRegen: 22,
  tackleTime: 0.8,
};

export const BALL = {
  radius: 8,
  friction: 0.62,
  stopSpeed: 14,
  controlRadius: 20,
  dribbleGap: 15,
  passSpeed: 560,
  shotSpeed: 820,
  shotRise: 160,
  maxSpeed: 900,
};

export const TEAMS = {
  home: {
    key: 'home',
    name: 'Senja Strikers',
    short: 'SEN',
    kit: '#ff7a1a',
    trim: '#ffd23f',
    socks: '#7c2d12',
    gkKit: '#facc15',
    attacks: 1,
  },
  away: {
    key: 'away',
    name: 'Teluk Titans',
    short: 'TEL',
    kit: '#0e7490',
    trim: '#a5f3fc',
    socks: '#164e63',
    gkKit: '#a3e635',
    attacks: -1,
  },
};

/** Shirt numbers and home/away kickoff spots, in formation order: GK, DF, DF, FW, FW. */
export const SQUAD = [
  { number: 1, role: 'gk', home: [0.05, 0.5], away: [0.95, 0.5] },
  { number: 4, role: 'df', home: [0.28, 0.3], away: [0.72, 0.3] },
  { number: 5, role: 'df', home: [0.28, 0.7], away: [0.72, 0.7] },
  { number: 9, role: 'fw', home: [0.46, 0.38], away: [0.54, 0.38] },
  { number: 10, role: 'fw', home: [0.46, 0.62], away: [0.54, 0.62] },
];

export const PALETTE = {
  backdrop: '#0c1f16',
  stand: '#123524',
  standEdge: '#1d4a32',
  grassA: '#2f9e4f',
  grassB: '#2a8f47',
  line: 'rgba(255,255,255,0.92)',
  net: 'rgba(255,255,255,0.85)',
  post: '#f8fafc',
  ball: '#f8fafc',
  ballMark: '#1e293b',
  text: '#f8fafc',
  muted: '#cbd5e1',
  panel: 'rgba(10, 25, 18, 0.92)',
  gold: '#fbbf24',
  danger: '#f87171',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'senja-strikers.best';
