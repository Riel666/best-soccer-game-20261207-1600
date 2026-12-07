// game.js — input, the match flow, and the main loop.
// Keyboard and mouse both play: WASD/arrows + Space + hold-J to shoot, or
// click to pass and hold-release the mouse to shoot. ?shot=cover|play|goal
// freezes a frame for screenshots instead of playing.
'use strict';

const state = makeState();
const keys = {};
let mouseDownAt = 0;
let mouseDownPos = null;
let lastTime = 0;

function controlledPlayer() { return state.players[state.controlled]; }

function switchControl() {
  // Always drive the Gull nearest the ball: the game follows the play.
  let best = null, bestD = Infinity;
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    if (p.team !== 'gulls') continue;
    const d = dist(p.x, p.y, state.ball.x, state.ball.y);
    if (d < bestD) { bestD = d; best = i; }
  }
  if (best !== null) state.controlled = best;
}

function startMatch() {
  state.phase = 'play';
  state.clock = MATCH_SECONDS;
  state.score = { gulls: 0, foxes: 0 };
  state.excitement = 0;
  state.sparks = [];
  resetPositions(state, 'gulls');
  state.kickoffText = 'KICKOFF — Harbor Gulls vs Ember Foxes';
  state.kickoffTimer = 1.4;
}

function onGoal(scorer) {
  state.score[scorer]++;
  const name = TEAMS[scorer].name;
  state.phase = 'goal';
  state.goalTimer = GOAL_PAUSE;
  state.goalText = 'GOAL!';
  state.goalSub = name + ' score — ' + state.score.gulls + '–' + state.score.foxes;
  state.excitement = 1;
  // Celebration sparks burst out of the net that was just beaten.
  const gx = scorer === 'gulls' ? PITCH.x1 : PITCH.x0;
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const sp = 50 + (i % 6) * 26;
    state.sparks.push({ x: gx, y: 430, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 1, color: i % 3 === 0 ? '#ffd94d' : i % 3 === 1 ? '#ffffff' : TEAMS[scorer].shirt });
  }
}

function afterGoalKickoff() {
  // The team that conceded kicks off again.
  const conceded = state.ball.x < 640 ? 'gulls' : 'foxes';
  const kicker = conceded === 'gulls' ? 'foxes' : 'gulls';
  resetPositions(state, kicker);
  state.phase = 'play';
  state.goalText = '';
  state.goalSub = '';
  state.kickoffText = 'KICKOFF — ' + TEAMS[kicker].name;
  state.kickoffTimer = 1.2;
}

function update(dt) {
  state.animTime += dt;
  state.excitement = Math.max(0, state.excitement - dt * 0.25);
  for (const s of state.sparks) {
    s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 260 * dt; s.life -= dt * 0.8;
  }
  state.sparks = state.sparks.filter((s) => s.life > 0);
  if (state.kickoffTimer > 0) state.kickoffTimer -= dt;

  if (state.phase === 'goal') {
    state.goalTimer -= dt;
    stepBall(state, dt);
    if (state.goalTimer <= 0) afterGoalKickoff();
    return;
  }
  if (state.phase !== 'play') return;

  state.clock -= dt;
  if (state.clock <= 0) {
    state.clock = 0;
    state.phase = 'fulltime';
    state.excitement = state.score.gulls === state.score.foxes ? 0.3 : 0.8;
    return;
  }

  // The human drives one Gull; the AI drives the other nine.
  const me = controlledPlayer();
  let mx = 0, my = 0;
  if (keys['arrowleft'] || keys['a']) mx -= 1;
  if (keys['arrowright'] || keys['d']) mx += 1;
  if (keys['arrowup'] || keys['w']) my -= 1;
  if (keys['arrowdown'] || keys['s']) my += 1;
  const sprint = !!(keys['shift']);
  integratePlayer(me, mx, my, sprint, dt);
  for (let i = 0; i < state.players.length; i++) {
    if (i === state.controlled) continue;
    const p = state.players[i];
    const wish = aiMove(state, p, dt);
    integratePlayer(p, wish.mx, wish.my, wish.sprint, dt);
  }

  // Shot charge: hold J or hold the mouse, release to shoot.
  if (keys['j'] || mouseDownPos) {
    state.charging = true;
    state.charge = Math.min(1, state.charge + dt / 0.9);
  }

  // The ball: dribble, loose play, steals, blocks, goals.
  const scorer = stepBall(state, dt);
  if (scorer) { onGoal(scorer); return; }
  pickupCheck(state);
  tackleCheck(state, dt);
  blockCheck(state);
  switchControl();
}

function frame(t) {
  requestAnimationFrame(frame);
  const dt = lastTime ? Math.min(1 / 30, Math.max(0, (t - lastTime) / 1000)) : 1 / 60;
  lastTime = t;
  if (!state.shotMode) update(dt);
  draw(state);
}

function doPassToward(tx, ty) {
  if (state.phase !== 'play') return;
  const me = controlledPlayer();
  if (state.ball.carrier !== me) return;
  passBall(state, me, tx, ty);
}

function doShoot() {
  if (state.phase !== 'play') return;
  const me = controlledPlayer();
  if (state.ball.carrier !== me) return;
  shootBall(state, me, Math.max(0.15, state.charge));
  state.charging = false;
  state.charge = 0;
}

function bindInput() {
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    keys[k] = true;
    if (k === 'enter' && (state.phase === 'title' || state.phase === 'fulltime')) startMatch();
    if (k === 'r' && state.phase === 'fulltime') startMatch();
    if (k === ' ' && state.phase === 'play') {
      const me = controlledPlayer();
      if (state.ball.carrier === me) {
        const mate = bestPassTarget(state, me);
        if (mate) passBall(state, me, mate.x, mate.y);
      }
    }
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    keys[k] = false;
    if (k === 'j') doShoot();
  });
  const canvas = document.getElementById('pitch');
  canvas.addEventListener('mousedown', (e) => {
    mouseDownAt = performance.now();
    const r = canvas.getBoundingClientRect();
    mouseDownPos = { x: (e.clientX - r.left) * (VIEW_W / r.width), y: (e.clientY - r.top) * (VIEW_H / r.height) };
    state.charging = true;
    state.charge = 0;
  });
  window.addEventListener('mouseup', (e) => {
    if (!mouseDownPos) return;
    const held = performance.now() - mouseDownAt;
    const pos = mouseDownPos;
    mouseDownPos = null;
    if (held < 220) {
      // A quick click is a pass toward the click.
      state.charging = false; state.charge = 0;
      doPassToward(pos.x, pos.y);
    } else {
      doShoot();
    }
    void e;
  });
  // Mouse charging builds while the button is held.
  window.addEventListener('mousemove', () => {});
}

function init() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  bindInput();
  if (shot === 'cover' || shot === 'play' || shot === 'goal') {
    applyShot(state, shot);
  }
  requestAnimationFrame(frame);
}

init();
