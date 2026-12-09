'use strict';
/*
 * BAULK physics. The server runs every shot from start to finish and sends the TV a recording.
 * Real ball behaviour: balls slide then roll, top/back spin (follow and draw), side spin off the
 * cushions, cloth friction, ball-to-ball and cushion energy loss, jaws that rattle.
 * Coordinates: metres, x right, y down the screen, z down into the cloth.
 */
const { R, pocketAt, closestOnSeg } = require('./tables');

const G = 9.81;
const MU_SLIDE = 0.2;        // cloth friction while sliding
const MU_ROLL = 0.011;       // rolling resistance
const SPIN_DECAY = 22;       // rad/s^2, side spin dying away on the cloth
const E_BALL = 0.94;         // ball-to-ball bounce
const E_CUSHION = 0.8;       // cushion bounce
const MU_CUSHION = 0.18;     // cushion grip on a spinning ball
const DT = 0.0005;           // 2000 steps a second
const FRAME = 0.02;          // record positions 50 times a second
const MAX_TIME = 22;
const MAX_SPEED = 8.2;

function grid(table) {
  if (table._grid) return table._grid;
  const C = 0.12, b = table.bounds, cells = new Map();
  for (const s of table.segs) {
    const x0 = Math.floor((Math.min(s.a[0], s.b[0]) - R - b.minX) / C), x1 = Math.floor((Math.max(s.a[0], s.b[0]) + R - b.minX) / C);
    const y0 = Math.floor((Math.min(s.a[1], s.b[1]) - R - b.minY) / C), y1 = Math.floor((Math.max(s.a[1], s.b[1]) + R - b.minY) / C);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const k = x * 1000 + y; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(s);
    }
  }
  const EMPTY = [];
  table._grid = (x, y) => cells.get(Math.floor((x - b.minX) / C) * 1000 + Math.floor((y - b.minY) / C)) || EMPTY;
  return table._grid;
}

/** Power 0..1 from the phone to a cue speed in m/s. */
function powerToSpeed(p) { p = Math.max(0, Math.min(1, p)); return 0.25 + (MAX_SPEED - 0.25) * Math.pow(p, 1.55); }

/**
 * Run one shot.
 * balls: [{id, x, y}] (id 0 is the cue ball). shot: {dir:[x,y], speed, side, top} with side/top in -1..1.
 */
function simulate(table, balls, shot) {
  const segsAt = grid(table);
  const B = balls.map(b => ({ id: b.id, x: b.x, y: b.y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: true, moving: false, rails: 0, checkedX: b.x, checkedY: b.y, lastX: b.x, lastY: b.y }));
  const cue = B.find(b => b.id === 0);
  const events = [], frames = [], potted = [];
  const info = { firstHit: null, cueRails: 0, railAfterHit: false, ballsHit: new Set(), banked: [], combos: [] };
  const ev = e => { if (events.length < 600 || e.k === 'p') events.push(e); };
  const keys = [];   // exact positions of both balls at each ball-on-ball contact

  // Cue strike. The tip can be up to half a radius off centre.
  const d = norm(shot.dir), V = Math.min(MAX_SPEED, Math.max(0.05, shot.speed));
  const side = clamp(shot.side || 0, -1, 1) * 0.5 * R, top = clamp(shot.top || 0, -1, 1) * 0.5 * R;
  cue.vx = d[0] * V; cue.vy = d[1] * V;
  const k = 5 * V / (2 * R * R);
  // Top/back spin about the axis across the shot; rolling spin for direction d is (dy, -dx)/R per unit speed.
  cue.wx = d[1] * k * top; cue.wy = -d[0] * k * top;
  // Side spin: torque of an off-centre hit.
  const right = [-d[1], d[0]];
  cue.wz = k * (side * right[0] * d[1] - side * right[1] * d[0]);
  cue.moving = true;
  ev({ t: 0, k: 'q', v: +V.toFixed(2) });

  let t = 0, nextFrame = 0;
  const struckBy = new Map();   // ball id -> id of the ball that last hit it
  while (t < MAX_TIME) {
    let any = false;
    // 1. Cloth friction and movement.
    for (const b of B) {
      if (!b.on || !b.moving) continue;
      any = true;
      const ux = b.vx + R * b.wy, uy = b.vy - R * b.wx;       // slip at the cloth
      const us = Math.sqrt(ux * ux + uy * uy);
      if (us > 1e-4) {
        const ax = -MU_SLIDE * G * ux / us, ay = -MU_SLIDE * G * uy / us;
        if (3.5 * MU_SLIDE * G * DT >= us) {                     // starts rolling this step
          b.vx -= ux * 2 / 7; b.vy -= uy * 2 / 7; roll(b);
        } else {
          b.vx += ax * DT; b.vy += ay * DT;
          b.wx += (5 / (2 * R)) * (-ay) * DT; b.wy += (5 / (2 * R)) * ax * DT;
        }
      } else {
        const s = Math.sqrt(b.vx * b.vx + b.vy * b.vy), dec = MU_ROLL * G * DT;
        if (s <= dec) { b.vx = b.vy = 0; b.wx = b.wy = 0; }
        else { b.vx *= (s - dec) / s; b.vy *= (s - dec) / s; roll(b); }
      }
      if (b.wz) { const dz = SPIN_DECAY * DT; b.wz = Math.abs(b.wz) <= dz ? 0 : b.wz - Math.sign(b.wz) * dz; }
      b.x += b.vx * DT; b.y += b.vy * DT;
      if (b.vx === 0 && b.vy === 0 && b.wx === 0 && b.wy === 0) { b.moving = false; b.wz = 0; }   // spinning on the spot changes nothing
    }
    if (!any) break;

    // 2. Ball against ball.
    for (let i = 0; i < B.length; i++) {
      const a = B[i]; if (!a.on) continue;
      for (let j = i + 1; j < B.length; j++) {
        const b = B[j]; if (!b.on || (!a.moving && !b.moving)) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
        if (d2 >= 4 * R * R) continue;
        const dist = Math.sqrt(d2) || 1e-9, nx = dx / dist, ny = dy / dist;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        const overlap = 2 * R - dist;
        a.x -= nx * overlap / 2; a.y -= ny * overlap / 2; b.x += nx * overlap / 2; b.y += ny * overlap / 2;
        if (rel <= 0) continue;
        const jn = rel * (1 + E_BALL) / 2;
        a.vx -= jn * nx; a.vy -= jn * ny; b.vx += jn * nx; b.vy += jn * ny;
        // A little "throw": cloth-like friction between the balls drags the object ball sideways.
        const tx = -ny, ty = nx;
        const slip = (a.vx - b.vx) * tx + (a.vy - b.vy) * ty + R * (a.wz + b.wz);
        const jt = clamp(-slip / 7, -0.06 * jn, 0.06 * jn);
        a.vx += jt * tx; a.vy += jt * ty; b.vx -= jt * tx; b.vy -= jt * ty;
        a.moving = b.moving = true;
        if (keys.length < 400) keys.push([+t.toFixed(4), a.id, Math.round(a.x * 10000), Math.round(a.y * 10000), b.id, Math.round(b.x * 10000), Math.round(b.y * 10000)]);
        if (rel > 0.02) ev({ t: +t.toFixed(3), k: 'b', v: +rel.toFixed(2), x: +((a.x + b.x) / 2).toFixed(3), y: +((a.y + b.y) / 2).toFixed(3) });
        if (a.id === 0 || b.id === 0) {
          const other = a.id === 0 ? b : a;
          if (info.firstHit === null) info.firstHit = other.id;
          info.ballsHit.add(other.id);
        }
        struckBy.set(b.id, a.id); struckBy.set(a.id, b.id);
      }
    }

    // 3. Cushions and jaws.
    for (const b of B) {
      if (!b.on || !b.moving) continue;
      for (const s of segsAt(b.x, b.y)) {
        const c = closestOnSeg([b.x, b.y], s);
        let nx = b.x - c[0], ny = b.y - c[1];
        const dist = Math.sqrt(nx * nx + ny * ny);
        if (dist >= R || dist < 1e-9) continue;
        nx /= dist; ny /= dist;
        b.x += nx * (R - dist); b.y += ny * (R - dist);
        const vn = b.vx * nx + b.vy * ny;
        if (vn >= 0) continue;
        // Normal bounce.
        const e = s.facing ? 0.6 : s.bumper ? 0.92 : E_CUSHION;
        b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny;
        // Pinball bumpers kick: a firm hit comes off faster than it went in.
        if (s.bumper && -vn > 0.12) { const kick = Math.min(1.2, 0.35 + -vn * 0.25); b.vx += kick * nx; b.vy += kick * ny; }
        // Side spin grips the cushion: slip of the contact point along the cushion.
        const tx = -ny, ty = nx;
        const slip = (b.vx * tx + b.vy * ty) + R * b.wz * (ny * tx - nx * ty);
        const maxJ = MU_CUSHION * (1 + e) * -vn;
        const jt = clamp(-slip * 2 / 7, -maxJ, maxJ);
        b.vx += jt * tx; b.vy += jt * ty;
        b.wz += (5 / (2 * R)) * jt * (ny * tx - nx * ty) * 0.5;
        // The cushion nose sits above centre and scrubs off some roll.
        b.wx *= 0.55; b.wy *= 0.55;
        if (-vn > 0.03) ev({ t: +t.toFixed(3), k: s.facing ? 'j' : s.bumper ? 'u' : 'c', v: +(-vn).toFixed(2), x: +b.x.toFixed(3), y: +b.y.toFixed(3) });
        if (b.id === 0) { info.cueRails++; if (info.firstHit !== null) info.railAfterHit = true; }
        else { b.rails++; if (info.firstHit !== null) info.railAfterHit = true; }
      }
    }

    // 4. Include balls nudged over a lip during contact resolution.
    for (const b of B) {
      if (!b.on || (!b.moving && b.x === b.checkedX && b.y === b.checkedY)) continue;
      b.checkedX = b.x; b.checkedY = b.y;
      const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      const pk = pocketAt(table, [b.x, b.y], speed);
      if (pk < 0) continue;
      b.on = false; b.moving = false;
      potted.push({ id: b.id, pocket: pk, t: +t.toFixed(3) });
      if (b.id !== 0 && b.rails > 0) info.banked.push(b.id);
      if (b.id !== 0 && struckBy.has(b.id) && struckBy.get(b.id) !== 0) info.combos.push(b.id);
      ev({ t: +t.toFixed(3), k: 'p', id: b.id, pk, v: +speed.toFixed(2), x: +b.x.toFixed(3), y: +b.y.toFixed(3) });
    }

    // 5. Record.
    if (t >= nextFrame) {
      const f = [];
      for (const b of B) {
        if (!b.on) continue;
        if (Math.abs(b.x - b.lastX) > 0.0002 || Math.abs(b.y - b.lastY) > 0.0002) {
          f.push(b.id, Math.round(b.x * 10000), Math.round(b.y * 10000));
          b.lastX = b.x; b.lastY = b.y;
        }
      }
      frames.push(f);
      nextFrame += FRAME;
    }
    t += DT;
  }
  if (process.env.BAULK_DEBUG && t >= MAX_TIME) console.log('CAP', JSON.stringify(B.filter(b => b.on && b.moving).map(b => ({ id: b.id, vx: b.vx, vy: b.vy, wx: b.wx, wy: b.wy, wz: b.wz }))));
  // Final frame so the TV lands exactly where the server did.
  const last = [];
  for (const b of B) if (b.on) last.push(b.id, Math.round(b.x * 10000), Math.round(b.y * 10000));
  frames.push(last);
  for (const b of B) { if (b.on) { b.x = +b.x.toFixed(5); b.y = +b.y.toFixed(5); } }

  return {
    duration: +t.toFixed(3), frameStep: FRAME, frames, keys, events, potted,
    balls: B.filter(b => b.on).map(b => ({ id: b.id, x: b.x, y: b.y })),
    firstHit: info.firstHit, railAfterHit: info.railAfterHit, cueRails: info.cueRails,
    ballsHit: Array.from(info.ballsHit), banked: info.banked, combos: info.combos
  };
}

function roll(b) { b.wx = b.vy / R; b.wy = -b.vx / R; }
function norm(v) { const l = Math.sqrt(v[0] * v[0] + v[1] * v[1]) || 1; return [v[0] / l, v[1] / l]; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, Number(v) || 0)); }

module.exports = { simulate, powerToSpeed, MAX_SPEED };
