// state.js — the constants, the two teams, and the match state.
// Stadium of Small Giants is a 5-a-side canvas soccer game: Harbor Gulls
// (teal) against Ember Foxes (orange), a two-minute match, first whistle to last.
'use strict';

// ---- view and pitch -------------------------------------------------------
const VIEW_W = 1280;
const VIEW_H = 800;
const SCORE_H = 54; // scoreboard strip across the top of the canvas
const PITCH = { x0: 70, y0: 104, x1: 1210, y1: 756 };
const GOAL_MOUTH = { y0: 350, y1: 510 }; // goal-mouth span on each goal line
const GOAL_DEPTH = 30; // how far the net sticks out past the line
const CROSSBAR_Z = 64; // a ball above this height sails over the bar
const MATCH_SECONDS = 120;
const PLAYER_R = 13;
const BALL_R = 9;

// ---- tuning ---------------------------------------------------------------
const WALK_SPEED = 168; // px per second
const SPRINT_SPEED = 238;
const SPRINT_DRAIN = 22; // stamina per second while sprinting
const STAMINA_REGEN = 14; // stamina per second while not sprinting
const BALL_FRICTION = 0.60; // ball speed kept per second (rolling drag)
const PASS_SPEED = 540;
const SHOT_BASE = 380;
const SHOT_POWER = 520;
const TACKLE_TIME = 0.30; // seconds pressed against the carrier to steal
const GOAL_PAUSE = 2.8; // seconds of celebration before the next kickoff

// ---- teams ----------------------------------------------------------------
const TEAMS = {
  gulls: { name: 'Harbor Gulls', short: 'GUL', shirt: '#0e8a7b', trim: '#eafaf6', keeper: '#f2c200' },
  foxes: { name: 'Ember Foxes', short: 'FOX', shirt: '#e86a1c', trim: '#fff3e6', keeper: '#7a4fd0' },
};
// 5-a-side shapes: goalkeeper, two defenders, midfielder, forward.
// Gulls defend the left goal and attack right; Foxes the other way round.
const FORMATION = {
  gulls: [[108, 430], [330, 300], [330, 560], [560, 430], [780, 430]],
  foxes: [[1172, 430], [950, 300], [950, 560], [720, 430], [500, 430]],
};
const ROLES = ['GK', 'DF', 'DF', 'MF', 'FW'];

// ---- deterministic random (seeded, so every render agrees) ----------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- state ----------------------------------------------------------------
function makePlayers() {
  const players = [];
  for (const team of ['gulls', 'foxes']) {
    for (let i = 0; i < 5; i++) {
      const spot = FORMATION[team][i];
      players.push({
        team, role: ROLES[i], num: i + 1,
        x: spot[0], y: spot[1], vx: 0, vy: 0,
        faceX: team === 'gulls' ? 1 : -1, faceY: 0,
        stamina: 100, pressTime: 0, shield: 0, dive: 0, diveY: 0,
      });
    }
  }
  return players;
}

function makeCrowd() {
  // Two stands, top and bottom, drawn as rows of tiny supporters.
  const rng = mulberry32(20261207);
  const palette = ['#e74c3c', '#f1c40f', '#3498db', '#ecf0f1', '#9b59b6', '#1abc9c', '#e67e22', '#fd79a8'];
  const crowd = [];
  for (let band = 0; band < 2; band++) {
    const yBase = band === 0 ? 62 : 762;
    for (let i = 0; i < 230; i++) {
      crowd.push({
        x: 58 + rng() * 1164,
        y: yBase + rng() * 34,
        color: palette[Math.floor(rng() * palette.length)],
        phase: rng() * Math.PI * 2,
        size: 3 + rng() * 2.5,
      });
    }
  }
  return crowd;
}

function makeState() {
  return {
    phase: 'title', // title | play | goal | fulltime
    clock: MATCH_SECONDS,
    score: { gulls: 0, foxes: 0 },
    goalTimer: 0,
    goalText: '',
    goalSub: '',
    kickoffText: '',
    kickoffTimer: 0,
    excitement: 0, // crowd energy, 0..1; jumps to 1 on a goal
    animTime: 0,
    ball: { x: 640, y: 430, z: 0, vx: 0, vy: 0, vz: 0, carrier: null, loose: true, lastTouch: 'gulls' },
    players: makePlayers(),
    controlled: 4, // index of the Gull the player drives (the forward at kickoff)
    charge: 0, // shot charge 0..1 while the shot key or mouse is held
    charging: false,
    crowd: makeCrowd(),
    sparks: [], // celebration sparks over the goal
    shotMode: null, // cover | play | goal when ?shot= is set (frozen frame)
  };
}

function resetPositions(state, kickoffTeam) {
  // Everyone back to the formation; the kickoff team's forward takes the ball.
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    const spot = FORMATION[p.team][i % 5];
    p.x = spot[0]; p.y = spot[1]; p.vx = 0; p.vy = 0;
    p.faceX = p.team === 'gulls' ? 1 : -1; p.faceY = 0;
    p.pressTime = 0; p.shield = 0; p.dive = 0;
    p.stamina = Math.min(100, p.stamina + 30);
  }
  const fw = state.players.find((p) => p.team === kickoffTeam && p.role === 'FW');
  state.ball.x = 640; state.ball.y = 430; state.ball.z = 0;
  state.ball.vx = 0; state.ball.vy = 0; state.ball.vz = 0;
  state.ball.carrier = fw; state.ball.loose = false; state.ball.lastTouch = kickoffTeam;
  state.controlled = state.players.indexOf(state.players.find((p) => p.team === 'gulls' && p.role === 'FW'));
}

// ---- frozen frames for screenshots (?shot=cover|play|goal) -----------------
function applyShot(state, shot) {
  state.shotMode = shot;
  state.phase = 'play';
  if (shot === 'cover') {
    // Kickoff shape: both teams in formation, ball at the centre spot.
    resetPositions(state, 'gulls');
    const fw = state.players.find((p) => p.team === 'gulls' && p.role === 'FW');
    fw.x = 668; fw.y = 412; fw.faceX = 1; fw.faceY = 0;
    state.ball.carrier = null; state.ball.loose = true;
    state.ball.x = 640; state.ball.y = 430;
    state.controlled = state.players.indexOf(fw);
    state.clock = MATCH_SECONDS;
    state.score = { gulls: 0, foxes: 0 };
    state.kickoffText = 'KICKOFF — Harbor Gulls vs Ember Foxes';
    state.kickoffTimer = 99; // banner stays put for the frozen frame
    state.animTime = 1.2;
  } else if (shot === 'play') {
    // An attacking move: the Gulls forward has the ball near the Foxes box,
    // a defender closing in, the keeper set. Gulls lead 1-0, 1:12 left.
    resetPositions(state, 'gulls');
    state.score = { gulls: 1, foxes: 0 };
    state.clock = 72;
    const fw = state.players.find((p) => p.team === 'gulls' && p.role === 'FW');
    fw.x = 985; fw.y = 398; fw.faceX = 1; fw.faceY = -0.2;
    state.ball.carrier = fw; state.ball.loose = false;
    state.ball.x = fw.x + fw.faceX * (PLAYER_R + BALL_R + 2);
    state.ball.y = fw.y + fw.faceY * (PLAYER_R + BALL_R + 2);
    const df = state.players.find((p) => p.team === 'foxes' && p.role === 'DF' && p.y < 430);
    df.x = 1030; df.y = 372;
    const gk = state.players.find((p) => p.team === 'foxes' && p.role === 'GK');
    gk.x = 1186; gk.y = 408;
    const mf = state.players.find((p) => p.team === 'gulls' && p.role === 'MF');
    mf.x = 830; mf.y = 500;
    state.controlled = state.players.indexOf(fw);
    state.excitement = 0.35;
    state.animTime = 2.6;
  } else if (shot === 'goal') {
    // The celebration moment: ball in the Foxes net, GOAL banner, crowd up.
    resetPositions(state, 'gulls');
    state.phase = 'goal';
    state.score = { gulls: 2, foxes: 1 };
    state.clock = 34;
    const fw = state.players.find((p) => p.team === 'gulls' && p.role === 'FW');
    fw.x = 1090; fw.y = 430; fw.faceX = 1; fw.faceY = 0;
    state.ball.x = 1198; state.ball.y = 428; state.ball.z = 0;
    state.ball.vx = 0; state.ball.vy = 0; state.ball.vz = 0;
    state.ball.carrier = null; state.ball.loose = true;
    const gk = state.players.find((p) => p.team === 'foxes' && p.role === 'GK');
    gk.x = 1168; gk.y = 470; // beaten keeper, down by the post
    state.goalText = 'GOAL!';
    state.goalSub = 'Harbor Gulls score — the Small Giants lead 2–1';
    state.goalTimer = 1.4;
    state.excitement = 1;
    state.animTime = 3.4;
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2;
      state.sparks.push({ x: 1150, y: 420, vx: Math.cos(a) * (60 + (i % 5) * 22), vy: Math.sin(a) * (60 + (i % 5) * 22) - 40, life: 1, color: i % 2 ? '#ffd94d' : '#ffffff' });
    }
  }
}
