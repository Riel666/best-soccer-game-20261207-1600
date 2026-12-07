// paint.js — everything the eye sees: stands, pitch, players, ball, board.
// All art is drawn in code; the game ships no image files at all.
'use strict';

let ctx = null;

function fmtClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return String(Math.floor(s / 60)) + ':' + String(s % 60).padStart(2, '0');
}

function drawScoreboard(state) {
  ctx.fillStyle = '#101c14';
  ctx.fillRect(0, 0, VIEW_W, SCORE_H);
  ctx.fillStyle = '#1d3a28';
  ctx.fillRect(0, SCORE_H - 3, VIEW_W, 3);
  ctx.textBaseline = 'middle';
  // Title, left.
  ctx.fillStyle = '#9fd6ae';
  ctx.font = 'bold 15px "Trebuchet MS", Verdana, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('STADIUM OF SMALL GIANTS', 18, SCORE_H / 2);
  // Score, centre.
  ctx.font = 'bold 26px "Trebuchet MS", Verdana, sans-serif';
  ctx.textAlign = 'center';
  const g = TEAMS.gulls, f = TEAMS.foxes;
  const left = g.short + '  ' + state.score.gulls;
  const right = state.score.foxes + '  ' + f.short;
  ctx.fillStyle = g.shirt;
  ctx.fillText(left, 560, SCORE_H / 2 + 1);
  ctx.fillStyle = '#e8f2ea';
  ctx.fillText('—', 640, SCORE_H / 2 + 1);
  ctx.fillStyle = f.shirt;
  ctx.fillText(right, 720, SCORE_H / 2 + 1);
  // Clock, right of the score.
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 24px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText(fmtClock(state.clock), 800, SCORE_H / 2 + 1);
  // Phase label.
  ctx.fillStyle = '#a9cbb4';
  ctx.font = '13px "Trebuchet MS", Verdana, sans-serif';
  ctx.textAlign = 'left';
  const phase = state.phase === 'fulltime' ? 'FULL TIME' : state.phase === 'goal' ? 'GOAL' : state.phase === 'title' ? 'KICKOFF SOON' : '1ST HALF';
  ctx.fillText(phase, 860, SCORE_H / 2);
  // Stamina of the player being driven, right edge.
  const me = state.players[state.controlled];
  ctx.textAlign = 'right';
  ctx.fillStyle = '#a9cbb4';
  ctx.fillText('SPRINT', 1130, SCORE_H / 2 - 9);
  ctx.fillStyle = '#24382c';
  ctx.fillRect(1140, SCORE_H / 2 - 16, 110, 12);
  ctx.fillStyle = me.stamina > 30 ? '#37c978' : '#e8a13c';
  ctx.fillRect(1140, SCORE_H / 2 - 16, 110 * (me.stamina / 100), 12);
  ctx.strokeStyle = '#5b7a66';
  ctx.strokeRect(1140, SCORE_H / 2 - 16, 110, 12);
}

function drawCrowd(state) {
  // Two stands of supporters; they bob gently, and leap when a goal goes in.
  for (const fan of state.crowd) {
    const jump = state.excitement > 0.05
      ? Math.abs(Math.sin(state.animTime * 7 + fan.phase)) * 13 * state.excitement
      : Math.abs(Math.sin(state.animTime * 1.4 + fan.phase)) * 1.2;
    const y = fan.y - jump;
    ctx.fillStyle = fan.color;
    ctx.beginPath();
    ctx.arc(fan.x, y - 3, fan.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(fan.x - fan.size, y, fan.size * 2, fan.size * 1.7);
  }
}

function drawPitch() {
  // Mow stripes.
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? '#2f8f40' : '#2a7d38';
    ctx.fillRect(PITCH.x0 + i * (PITCH.x1 - PITCH.x0) / 10, PITCH.y0, (PITCH.x1 - PITCH.x0) / 10 + 1, PITCH.y1 - PITCH.y0);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.strokeRect(PITCH.x0, PITCH.y0, PITCH.x1 - PITCH.x0, PITCH.y1 - PITCH.y0);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(640, PITCH.y0); ctx.lineTo(640, PITCH.y1);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(640, 430, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.arc(640, 430, 4, 0, Math.PI * 2); ctx.fill();
  // Penalty boxes and six-yard boxes, both ends.
  for (const side of [0, 1]) {
    const x = side === 0 ? PITCH.x0 : PITCH.x1;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(x, x + dir * 150), 250, 150, 360);
    ctx.strokeRect(Math.min(x, x + dir * 62), 330, 62, 200);
    ctx.beginPath(); ctx.arc(x + dir * 108, 430, 4, 0, Math.PI * 2); ctx.fill();
  }
  // Corner arcs.
  for (const [cx, cy, a0] of [[PITCH.x0, PITCH.y0, 0], [PITCH.x1, PITCH.y0, Math.PI / 2], [PITCH.x1, PITCH.y1, Math.PI], [PITCH.x0, PITCH.y1, Math.PI * 1.5]]) {
    ctx.beginPath(); ctx.arc(cx, cy, 14, a0, a0 + Math.PI / 2); ctx.stroke();
  }
}

function drawGoals() {
  // Nets stick out past each goal line; the mouth is the white frame.
  for (const side of [0, 1]) {
    const x = side === 0 ? PITCH.x0 : PITCH.x1;
    const dir = side === 0 ? -1 : 1;
    const nx = x + dir * GOAL_DEPTH;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(Math.min(x, nx), GOAL_MOUTH.y0, GOAL_DEPTH, GOAL_MOUTH.y1 - GOAL_MOUTH.y0);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= GOAL_DEPTH; gx += 10) {
      ctx.beginPath(); ctx.moveTo(x + dir * gx, GOAL_MOUTH.y0); ctx.lineTo(x + dir * gx, GOAL_MOUTH.y1); ctx.stroke();
    }
    for (let gy = GOAL_MOUTH.y0; gy <= GOAL_MOUTH.y1; gy += 16) {
      ctx.beginPath(); ctx.moveTo(Math.min(x, nx), gy); ctx.lineTo(Math.max(x, nx), gy); ctx.stroke();
    }
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x, GOAL_MOUTH.y0); ctx.lineTo(x, GOAL_MOUTH.y1);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(x, GOAL_MOUTH.y0, 3, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, GOAL_MOUTH.y1, 3, 0, Math.PI * 2); ctx.fill();
  }
}

function drawPlayers(state) {
  const b = state.ball;
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    const team = TEAMS[p.team];
    const shirt = p.role === 'GK' ? team.keeper : team.shirt;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + PLAYER_R - 2, PLAYER_R, 5, 0, 0, Math.PI * 2); ctx.fill();
    // Body.
    ctx.fillStyle = shirt;
    ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R, 0, Math.PI * 2); ctx.stroke();
    // Facing tick.
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.faceX * (PLAYER_R + 5), p.y + p.faceY * (PLAYER_R + 5)); ctx.stroke();
    // Number.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px "Trebuchet MS", Verdana, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(p.num), p.x, p.y + 0.5);
    // The driven player gets a ring and a marker so the eye finds them.
    if (i === state.controlled && state.phase === 'play') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R + 5, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - PLAYER_R - 16);
      ctx.lineTo(p.x - 6, p.y - PLAYER_R - 26);
      ctx.lineTo(p.x + 6, p.y - PLAYER_R - 26);
      ctx.closePath(); ctx.fill();
    }
    // Tired legs show: a faint ring shrinks as stamina drains.
    if (p.stamina < 30) {
      ctx.strokeStyle = 'rgba(232,161,60,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_R + 8, 0, Math.PI * 2 * (p.stamina / 30)); ctx.stroke();
    }
  }
  void b;
}

function drawBall(state) {
  const b = state.ball;
  const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  // Motion trail so the ball reads at speed.
  if (speed > 260) {
    ctx.fillStyle = 'rgba(255,255,255,0.30)';
    ctx.beginPath(); ctx.arc(b.x - b.vx * 0.02, b.y - b.vy * 0.02, BALL_R * 0.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.arc(b.x - b.vx * 0.04, b.y - b.vy * 0.04, BALL_R * 0.6, 0, Math.PI * 2); ctx.fill();
  }
  // Shadow stays on the grass; the ball itself lifts with z.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath(); ctx.ellipse(b.x, b.y + 4, BALL_R * (1 - Math.min(0.4, b.z / 300)), 4, 0, 0, Math.PI * 2); ctx.fill();
  const by = b.y - b.z * 0.85;
  const r = BALL_R + b.z * 0.015;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(b.x, by, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(b.x, by, r, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(b.x, by, r * 0.32, 0, Math.PI * 2); ctx.fill();
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.5;
    ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * r * 0.68, by + Math.sin(a) * r * 0.68, r * 0.16, 0, Math.PI * 2); ctx.fill();
  }
}

function drawSparks(state) {
  for (const s of state.sparks) {
    ctx.globalAlpha = Math.max(0, s.life);
    ctx.fillStyle = s.color;
    ctx.beginPath(); ctx.arc(s.x, s.y, 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function banner(text, sub, color) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(8,20,12,0.72)';
  const w = Math.max(420, ctx.measureText(text).width + 90);
  ctx.fillRect(640 - w / 2, 268, w, sub ? 118 : 84);
  ctx.fillStyle = color || '#ffd94d';
  ctx.font = 'bold 56px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText(text, 640, sub ? 306 : 310);
  if (sub) {
    ctx.fillStyle = '#eef6ee';
    ctx.font = '19px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText(sub, 640, 352);
  }
}

function drawTitle(state) {
  ctx.fillStyle = 'rgba(6,18,11,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 64px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('STADIUM OF SMALL GIANTS', 640, 300);
  ctx.fillStyle = '#eef6ee';
  ctx.font = '24px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('Harbor Gulls vs Ember Foxes — a two-minute five-a-side match', 640, 360);
  ctx.font = '18px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillStyle = '#bcd8c2';
  ctx.fillText('WASD / arrows to move · Space to pass · hold J or the mouse to charge a shot', 640, 420);
  ctx.fillText('Click to pass toward the click · Shift to sprint (watch the stamina bar)', 640, 448);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('Press ENTER to kick off', 640, 520);
}

function drawFullTime(state) {
  ctx.fillStyle = 'rgba(6,18,11,0.66)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const g = state.score.gulls, f = state.score.foxes;
  const result = g > f ? 'HARBOR GULLS WIN' : f > g ? 'EMBER FOXES WIN' : 'A DRAW AT THE SMALL GIANTS';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 54px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('FULL TIME', 640, 300);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('Harbor Gulls ' + g + ' — ' + f + ' Ember Foxes', 640, 372);
  ctx.fillStyle = '#bcd8c2';
  ctx.font = '22px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText(result, 640, 428);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px "Trebuchet MS", Verdana, sans-serif';
  ctx.fillText('Press R to play again', 640, 500);
}

// ---- the frame ---------------------------------------------------------------
function draw(state) {
  const canvas = document.getElementById('pitch');
  if (!ctx) ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  drawScoreboard(state);
  drawCrowd(state);
  drawPitch();
  drawGoals();
  drawPlayers(state);
  drawBall(state);
  drawSparks(state);
  if (state.phase === 'goal') banner(state.goalText, state.goalSub, '#ffd94d');
  else if (state.kickoffTimer > 0 && state.phase === 'play') {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(8,20,12,0.66)';
    ctx.fillRect(440, 300, 400, 52);
    ctx.fillStyle = '#eef6ee';
    ctx.font = 'bold 24px "Trebuchet MS", Verdana, sans-serif';
    ctx.fillText(state.kickoffText, 640, 327);
  }
  // Shot-charge meter above the carrier while a shot is being wound up.
  if (state.charging && state.phase === 'play') {
    const me = state.players[state.controlled];
    ctx.fillStyle = 'rgba(8,20,12,0.7)';
    ctx.fillRect(me.x - 34, me.y - PLAYER_R - 34, 68, 10);
    ctx.fillStyle = state.charge > 0.7 ? '#e74c3c' : '#ffd94d';
    ctx.fillRect(me.x - 33, me.y - PLAYER_R - 33, 66 * state.charge, 8);
  }
  if (state.phase === 'title') drawTitle(state);
  if (state.phase === 'fulltime') drawFullTime(state);
}
