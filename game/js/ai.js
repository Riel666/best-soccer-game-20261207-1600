// ai.js — the brains for every player the human is not driving.
// Teammates find space, opponents press the carrier, and each keeper guards
// the line and dives at a shot. The human always drives the Gull nearest the ball.
'use strict';

function nearestPlayer(state, team, x, y) {
  let best = null, bestD = Infinity;
  for (const p of state.players) {
    if (team && p.team !== team) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function nearestOpponent(state, p) {
  return nearestPlayer(state, p.team === 'gulls' ? 'foxes' : 'gulls', p.x, p.y);
}

// Where a player should stand when the play is elsewhere: their formation
// spot, pulled toward the ball when their team has it, toward their own goal
// when the other team does.
function anchorFor(state, p) {
  const spot = FORMATION[p.team][state.players.indexOf(p) % 5];
  const b = state.ball;
  const ownGoalX = p.team === 'gulls' ? PITCH.x0 : PITCH.x1;
  let ax = spot[0], ay = spot[1];
  if (b.lastTouch === p.team) {
    ax += (b.x - ax) * 0.22;
    ay += (b.y - ay) * 0.22;
  } else {
    ax += (ownGoalX - ax) * 0.18;
    ay += (430 - ay) * 0.10;
  }
  return { x: ax, y: ay };
}

function moveToward(p, tx, ty, sprint) {
  const dx = tx - p.x, dy = ty - p.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 6) return { mx: 0, my: 0, sprint: false };
  return { mx: dx / d, my: dy / d, sprint: !!sprint && d > 90 };
}

// The keeper's job: hold the line between ball and goal, and dive when a
// shot is flying at the net.
function keeperMove(state, p, dt) {
  const b = state.ball;
  const goalX = p.team === 'gulls' ? PITCH.x0 : PITCH.x1;
  const homeX = goalX + (p.team === 'gulls' ? 16 : -16);
  if (p.dive > 0) {
    // Mid-dive: keep flying toward the dive target.
    return moveToward(p, homeX, p.diveY, false);
  }
  const towardGoal = (b.lastTouch !== p.team) && !b.carrier
    ? (p.team === 'gulls' ? b.vx < -260 : b.vx > 260) : false;
  const closeShot = !b.carrier && Math.abs(b.x - goalX) < 300 && towardGoal && b.z < CROSSBAR_Z;
  if (closeShot) {
    // Dive at where the ball will cross the line.
    const t = Math.abs((goalX - b.x) / (b.vx || 1));
    p.diveY = clamp(b.y + b.vy * t, GOAL_MOUTH.y0 + 8, GOAL_MOUTH.y1 - 8);
    p.dive = 0.42;
    return moveToward(p, homeX, p.diveY, false);
  }
  // Shuffle along the line, tracking the ball but never leaving the mouth.
  const ty = clamp(430 + (b.y - 430) * 0.55, GOAL_MOUTH.y0 + 12, GOAL_MOUTH.y1 - 12);
  const tx = homeX + (p.team === 'gulls' ? 1 : -1) * clamp(Math.abs(b.x - goalX) < 320 ? 14 : 0, 0, 14);
  return moveToward(p, tx, ty, false);
}

// What a carrier with the ball does when the AI drives them: dribble at the
// goal, pass out of pressure, shoot when close enough to fancy it.
function carrierMove(state, p) {
  const b = state.ball;
  const goalX = p.team === 'gulls' ? PITCH.x1 : PITCH.x0;
  const goalD = dist(p.x, p.y, goalX, 430);
  const presser = nearestOpponent(state, p);
  const pressed = presser && dist(presser.x, presser.y, p.x, p.y) < 62;
  if (goalD < 300 && Math.abs(p.y - 430) < 170) {
    // In range: hit it. Power grows the closer the shot is.
    const power = clamp(1 - goalD / 420, 0.45, 0.95);
    shootBall(state, p, power);
    return { mx: 0, my: 0, sprint: false };
  }
  if (pressed) {
    const mate = bestPassTarget(state, p);
    if (mate) { passBall(state, p, mate.x, mate.y); return { mx: 0, my: 0, sprint: false }; }
  }
  // Dribble toward the goal, steering around the nearest defender.
  let tx = goalX, ty = 430;
  if (presser) {
    const away = p.y < presser.y ? -1 : 1;
    ty = clamp(p.y + away * 90, PITCH.y0 + 40, PITCH.y1 - 40);
  }
  return moveToward(p, tx, ty, goalD > 200);
}

// One AI decision per player, per frame. Returns a move wish for physics.
function aiMove(state, p, dt) {
  const b = state.ball;
  if (p.role === 'GK') return keeperMove(state, p, dt);
  if (b.carrier === p) return carrierMove(state, p);
  if (b.loose) {
    // A loose ball is a race: the nearest of each team chases it.
    const chaser = nearestPlayer(state, p.team, b.x, b.y);
    if (chaser === p) {
      const t = 0.25; // meet the ball where it will be, not where it is
      return moveToward(p, b.x + b.vx * t, b.y + b.vy * t, true);
    }
    const a = anchorFor(state, p);
    return moveToward(p, a.x, a.y, false);
  }
  if (b.carrier.team === p.team) {
    // Our ball: find space ahead of it to receive a pass.
    const a = anchorFor(state, p);
    const spread = p.role === 'FW' ? 90 : 40;
    return moveToward(p, a.x + (p.team === 'gulls' ? spread : -spread), a.y, false);
  }
  // Their ball: the two nearest press, the rest fall back to shape.
  const chasers = [...state.players]
    .filter((q) => q.team === p.team && q.role !== 'GK')
    .sort((a, b2) => dist(a.x, a.y, b.carrier.x, b.carrier.y) - dist(b2.x, b2.y, b.carrier.x, b.carrier.y));
  if (chasers[0] === p || chasers[1] === p) {
    return moveToward(p, b.carrier.x, b.carrier.y, true);
  }
  const a = anchorFor(state, p);
  return moveToward(p, a.x, a.y, false);
}
