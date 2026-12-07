// physics.js — movement, the ball, passing, shooting, tackling, goals.
// Nothing here knows about keys or AI: it only moves bodies and settles the ball.
'use strict';

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function dist(ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; return Math.sqrt(dx * dx + dy * dy); }

// ---- players --------------------------------------------------------------
function integratePlayer(p, mx, my, sprint, dt) {
  // mx, my is a unit-ish wish direction; sprint only works with stamina left.
  const wantSprint = sprint && p.stamina > 5;
  const speed = wantSprint ? SPRINT_SPEED : WALK_SPEED;
  if (wantSprint) p.stamina = Math.max(0, p.stamina - SPRINT_DRAIN * dt);
  else p.stamina = Math.min(100, p.stamina + STAMINA_REGEN * dt);
  const len = Math.sqrt(mx * mx + my * my);
  if (len > 0.01) {
    const tx = (mx / len) * speed, ty = (my / len) * speed;
    p.vx += (tx - p.vx) * Math.min(1, dt * 10);
    p.vy += (ty - p.vy) * Math.min(1, dt * 10);
    p.faceX = mx / len; p.faceY = my / len;
  } else {
    p.vx *= Math.max(0, 1 - dt * 8);
    p.vy *= Math.max(0, 1 - dt * 8);
  }
  p.x = clamp(p.x + p.vx * dt, PITCH.x0 + PLAYER_R, PITCH.x1 - PLAYER_R);
  p.y = clamp(p.y + p.vy * dt, PITCH.y0 + PLAYER_R, PITCH.y1 - PLAYER_R);
  if (p.shield > 0) p.shield -= dt;
  if (p.dive > 0) p.dive -= dt;
}

// ---- the ball ---------------------------------------------------------------
function placeBallOnCarrier(state) {
  const b = state.ball, c = b.carrier;
  if (!c) return;
  b.x = c.x + c.faceX * (PLAYER_R + BALL_R + 2);
  b.y = c.y + c.faceY * (PLAYER_R + BALL_R + 2);
  b.z = 0;
  b.vx = c.vx; b.vy = c.vy; b.vz = 0;
}

function stepBall(state, dt) {
  const b = state.ball;
  if (b.carrier) { placeBallOnCarrier(state); return null; }
  const drag = Math.pow(BALL_FRICTION, dt);
  b.vx *= drag; b.vy *= drag;
  if (Math.abs(b.vx) < 4) b.vx = 0;
  if (Math.abs(b.vy) < 4) b.vy = 0;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  // Height: a shot rises, gravity brings it back, it bounces once, softly.
  if (b.z > 0 || b.vz !== 0) {
    b.vz -= 900 * dt;
    b.z += b.vz * dt;
    if (b.z <= 0) { b.z = 0; b.vz = -b.vz * 0.45; if (Math.abs(b.vz) < 40) b.vz = 0; }
  }
  // Top and bottom walls always bounce the ball back into play.
  if (b.y < PITCH.y0 + BALL_R) { b.y = PITCH.y0 + BALL_R; b.vy = Math.abs(b.vy) * 0.7; }
  if (b.y > PITCH.y1 - BALL_R) { b.y = PITCH.y1 - BALL_R; b.vy = -Math.abs(b.vy) * 0.7; }
  // Goal lines: inside the mouth and under the bar is a goal, otherwise a wall.
  // During the celebration the net just catches the ball and holds it.
  const inMouth = b.y > GOAL_MOUTH.y0 && b.y < GOAL_MOUTH.y1;
  if (state.phase === 'goal') {
    b.x = clamp(b.x, PITCH.x0 - GOAL_DEPTH + BALL_R, PITCH.x1 + GOAL_DEPTH - BALL_R);
    return null;
  }
  if (b.x < PITCH.x0 + BALL_R) {
    if (inMouth && b.z < CROSSBAR_Z) return 'foxes'; // into the Gulls' goal
    b.x = PITCH.x0 + BALL_R; b.vx = Math.abs(b.vx) * 0.7;
  }
  if (b.x > PITCH.x1 - BALL_R) {
    if (inMouth && b.z < CROSSBAR_Z) return 'gulls'; // into the Foxes' goal
    b.x = PITCH.x1 - BALL_R; b.vx = -Math.abs(b.vx) * 0.7;
  }
  return null;
}

// ---- passing and shooting ---------------------------------------------------
function passBall(state, passer, tx, ty) {
  const b = state.ball;
  const dx = tx - passer.x, dy = ty - passer.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1) return;
  b.carrier = null; b.loose = true;
  b.vx = (dx / d) * PASS_SPEED; b.vy = (dy / d) * PASS_SPEED;
  b.vz = 55; // a pass lifts just enough to travel
  b.lastTouch = passer.team;
  passer.shield = 0.25; // the passer cannot win it straight back
}

function shootBall(state, shooter, power) {
  const b = state.ball;
  const goalX = shooter.team === 'gulls' ? PITCH.x1 : PITCH.x0;
  const aimY = clamp(b.y + shooter.faceY * 130, GOAL_MOUTH.y0 + 16, GOAL_MOUTH.y1 - 16);
  const dx = goalX - b.x, dy = aimY - b.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const speed = SHOT_BASE + SHOT_POWER * power;
  b.carrier = null; b.loose = true;
  b.vx = (dx / d) * speed; b.vy = (dy / d) * speed;
  b.vz = 130 + 330 * power; // a hard shot rises off the boot
  b.lastTouch = shooter.team;
  shooter.shield = 0.3;
}

// Pick the teammate the pass should find: the one best lined up with the
// passer's facing direction, preferring a closer runner.
function bestPassTarget(state, passer) {
  let best = null, bestScore = -Infinity;
  for (const p of state.players) {
    if (p.team !== passer.team || p === passer) continue;
    const dx = p.x - passer.x, dy = p.y - passer.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1) continue;
    const align = (dx * passer.faceX + dy * passer.faceY) / d;
    const score = align * 2 - d / 500;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

// ---- pickup and tackling ------------------------------------------------------
function pickupCheck(state) {
  const b = state.ball;
  if (!b.loose || b.z > 26) return;
  const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  if (speed > 430) return; // too hot to trap; the keeper may still block it
  let best = null, bestD = 24;
  for (const p of state.players) {
    if (p.shield > 0) continue;
    const d = dist(p.x, p.y, b.x, b.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  if (best) {
    b.carrier = best; b.loose = false; b.lastTouch = best.team;
    best.shield = 0.45;
  }
}

function tackleCheck(state, dt) {
  const b = state.ball;
  if (!b.carrier || b.carrier.shield > 0) return;
  const carrier = b.carrier;
  for (const p of state.players) {
    if (p.team === carrier.team) continue;
    if (dist(p.x, p.y, carrier.x, carrier.y) < 26) {
      p.pressTime += dt;
      if (p.pressTime >= TACKLE_TIME) {
        // The press wins the ball: the tackler takes it at the carrier's feet.
        b.carrier = p; b.loose = false; b.lastTouch = p.team;
        p.shield = 0.45; p.pressTime = 0;
        placeBallOnCarrier(state);
        return;
      }
    } else {
      p.pressTime = 0;
    }
  }
}

// A keeper (or any player) standing in a fast ball's way knocks it down.
function blockCheck(state) {
  const b = state.ball;
  if (!b.loose) return;
  const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  if (speed < 300 || b.z > 40) return;
  for (const p of state.players) {
    if (p.team === b.lastTouch) continue;
    if (dist(p.x, p.y, b.x, b.y) < 26) {
      b.vx = -b.vx * 0.35; b.vy = -b.vy * 0.35 + (b.y - p.y) * 2;
      b.vz = 60;
      p.shield = 0.4;
      return;
    }
  }
}
