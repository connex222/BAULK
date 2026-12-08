'use strict';
/*
 * BAULK trick shots. Each challenge is a small layout made for the table being played, and is only
 * used once the physics has proved it can be done: the shot that does it is kept as `sol`, which is
 * also how the computer players attempt it (with their usual wobble).
 *
 * Kinds: pot (a clean cut), long (the length of the table), plant (pot one ball off another),
 * thread (pot it between two blockers) and bank (off a cushion first).
 */
const { R, canPlace, castAim } = require('./tables');
const { simulate, powerToSpeed } = require('./physics');

const KINDS = ['pot', 'plant', 'thread', 'bank', 'long'];
const TEXT = {
  pot: n => 'Pot the ' + n,
  long: n => 'Long pot: the ' + n + ' from the far end',
  plant: (n, m) => 'Plant: pot the ' + n + ' off the ' + m,
  thread: n => 'Thread it: pot the ' + n + ' between the blockers',
  bank: n => 'Bank it: pot the ' + n + ' off a cushion'
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const len = a => Math.hypot(a[0], a[1]);
const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

/** Did this shot do the challenge? */
function success(ch, res) {
  const potted = res.potted.map(p => p.id);
  if (potted.includes(0) || !potted.includes(ch.target)) return false;
  if (ch.kind === 'plant') return res.firstHit === ch.other;
  if (ch.kind === 'thread') return res.firstHit === ch.target && !ch.blockers.some(id => potted.includes(id));
  if (ch.kind === 'bank') return res.banked.includes(ch.target) && res.firstHit === ch.target;
  return res.firstHit === ch.target;
}

/** Where a ball has to be sent to drop in pocket pk, and which way is "into the table" from it. */
function pocketAim(pk) {
  if (pk.kind === 'hole') return { at: pk.hole, inward: null };
  return { at: pk.hole, inward: mul(pk.n, -1) };
}

function ghostShot(cue, ball, to) {
  const d = norm(sub(to, ball)), ghost = sub(ball, mul(d, 2 * R));
  return { a: Math.atan2(ghost[1] - cue[1], ghost[0] - cue[0]), cut: dot(norm(sub(ghost, cue)), d) };
}

// A challenge must be fair: the shot still works if the aim is a touch off either way.
const TOLERANCE = { pot: 0.008, long: 0.004, plant: 0.005, thread: 0.006, bank: 0.004 };
function tryShots(table, balls, ch, shots) {
  const works = (a, p, sy) => success(ch, simulate(table, balls, { dir: [Math.cos(a), Math.sin(a)], speed: powerToSpeed(p), side: 0, top: sy || 0 }));
  const tol = TOLERANCE[ch.kind];
  for (const s of shots) {
    if (works(s.a, s.p, s.sy) && works(s.a - tol, s.p, s.sy) && works(s.a + tol, s.p, s.sy) && works(s.a, s.p * 1.08, s.sy) && works(s.a, s.p * 0.92, s.sy)) return s;
  }
  return null;
}

/** One attempt at building a challenge of a kind. Returns null if this layout does not work. */
function attempt(table, kind, rnd) {
  const pk = table.pockets[Math.floor(rnd() * table.pockets.length)];
  const { at, inward } = pocketAim(pk);
  const randDir = () => { const a = rnd() * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; };
  const ids = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15].sort(() => rnd() - 0.5);
  const free = (p, list) => canPlace(table, p, list, -1);
  // The object ball: a little way out from the pocket, a bit to one side.
  const outDir = inward ? norm(add(inward, mul([-inward[1], inward[0]], (rnd() - 0.5) * 1.2))) : randDir();
  const dist = kind === 'long' ? 0.18 + rnd() * 0.15 : kind === 'bank' ? 0.35 + rnd() * 0.3 : 0.2 + rnd() * 0.3;
  const ballP = add(at, mul(outDir, dist + (pk.holeR || 0)));
  if (!free(ballP, [])) return null;
  const target = ids[0];
  const balls = [{ id: target, x: ballP[0], y: ballP[1] }];
  const ch = { kind, target, other: null, blockers: [] };
  const b = table.bounds, span = Math.hypot(b.w, b.h);

  if (kind === 'bank') {
    // Aim the object ball at the pocket's mirror image in a long cushion.
    const cushions = table.segs.filter(s => s.cushion && !s.bumper && s.len > 0.3);
    if (!cushions.length) return null;
    const s = cushions[Math.floor(rnd() * cushions.length)];
    const nIn = norm([-s.d[1], s.d[0]]);                         // try both sides: interior is where the ball is
    const side = dot(sub(ballP, s.a), nIn) > 0 ? nIn : mul(nIn, -1);
    const line = add(s.a, mul(side, R));                         // the ball centre bounces R off the nose
    const rel = sub(at, line), mirror = sub(at, mul(side, 2 * dot(rel, side)));
    const cueDir = randDir(), cueP = add(ballP, mul(cueDir, 0.35 + rnd() * 0.45));
    if (!free(cueP, balls)) return null;
    const g = ghostShot(cueP, ballP, mirror);
    if (g.cut < 0.55) return null;
    const hit = castAim(table, cueP, [Math.cos(g.a), Math.sin(g.a)], balls);
    if (hit.ball !== target) return null;
    const all = [{ id: 0, x: cueP[0], y: cueP[1] }].concat(balls);
    // Cushions are not perfect mirrors (they grip and soak up pace), so look either side of the line.
    const shots = [];
    for (const da of [0, -0.01, 0.01, -0.02, 0.02, -0.03, 0.03]) for (const p of [0.55, 0.75]) shots.push({ a: g.a + da, p });
    const sol = tryShots(table, all, ch, shots);
    return sol ? { ch, balls: all, sol } : null;
  }

  if (kind === 'plant') {
    // The second ball sits behind the target on the line to the pocket; hit it into the target.
    const toPocket = norm(sub(at, ballP));
    const otherP = sub(ballP, mul(toPocket, 2 * R + 0.012 + rnd() * 0.05));
    if (!free(otherP, balls)) return null;
    const other = ids[1];
    balls.push({ id: other, x: otherP[0], y: otherP[1] });
    ch.other = other;
    const off = (rnd() - 0.5) * 1.0, back = mul(toPocket, -1);
    const cueDir = norm(add(back, mul([-back[1], back[0]], off)));
    const cueP = add(otherP, mul(cueDir, 0.35 + rnd() * 0.45));
    if (!free(cueP, balls)) return null;
    // Push the second ball straight along the line: aim its ghost ball at the target's centre.
    const g = ghostShot(cueP, otherP, ballP);
    const hit = castAim(table, cueP, [Math.cos(g.a), Math.sin(g.a)], balls);
    if (hit.ball !== other || g.cut < 0.5) return null;
    const all = [{ id: 0, x: cueP[0], y: cueP[1] }].concat(balls);
    const sol = tryShots(table, all, ch, [0.4, 0.55, 0.3, 0.7].map(p => ({ a: g.a, p })));
    return sol ? { ch, balls: all, sol } : null;
  }

  // pot, long and thread: a straight cut into the pocket.
  const back = norm(sub(ballP, at));
  const off = (rnd() - 0.5) * (kind === 'long' ? 0.5 : 1.1);
  const cueDir = norm(add(back, mul([-back[1], back[0]], off)));
  const far = kind === 'long' ? span * (0.55 + rnd() * 0.2) : 0.3 + rnd() * 0.4;
  const cueP = add(ballP, mul(cueDir, far));
  if (!free(cueP, balls)) return null;
  const g = ghostShot(cueP, ballP, at);
  if (g.cut < (kind === 'long' ? 0.8 : 0.45)) return null;
  if (kind === 'thread') {
    // Two blockers either side of the white's path, half way along, leaving a narrow gap.
    const cueGhost = [Math.cos(g.a), Math.sin(g.a)], mid = add(cueP, mul(cueGhost, Math.max(0.15, len(sub(ballP, cueP)) * 0.5)));
    const perp = [-cueGhost[1], cueGhost[0]], gap = R * 2 + 0.018 + rnd() * 0.015;
    for (const k of [1, -1]) {
      const p = add(mid, mul(perp, k * gap));
      if (!free(p, balls)) return null;
      const id = ids[balls.length]; balls.push({ id, x: p[0], y: p[1] }); ch.blockers.push(id);
    }
  }
  const hit = castAim(table, cueP, [Math.cos(g.a), Math.sin(g.a)], balls);
  if (hit.ball !== target) return null;
  const all = [{ id: 0, x: cueP[0], y: cueP[1] }].concat(balls);
  const sol = tryShots(table, all, ch, [0.35, 0.5, 0.65, 0.25, 0.8].map(p => ({ a: g.a, p })));
  return sol ? { ch, balls: all, sol } : null;
}

/** Build challenge number `no` (1-based) for a table. Falls back to an easier kind if a table cannot do one. */
function make(table, no, rnd) {
  rnd = rnd || Math.random;
  const order = [KINDS[(no - 1) % KINDS.length], 'pot'];
  for (const kind of order) {
    const stopAt = Date.now() + (kind === 'pot' ? 800 : 250);   // keep the server snappy: fall back to a plain pot
    for (let i = 0, tries = kind === 'pot' ? 400 : 120; i < tries && Date.now() < stopAt; i++) {
      const got = attempt(table, kind, rnd);
      if (!got) continue;
      const { ch, balls, sol } = got;
      const round = b => ({ id: b.id, x: +b.x.toFixed(5), y: +b.y.toFixed(5) });
      return {
        kind: ch.kind, target: ch.target, other: ch.other, blockers: ch.blockers,
        text: TEXT[ch.kind](ch.target, ch.other), layout: balls.map(round), sol: { a: sol.a, p: sol.p, sy: sol.sy || 0 }
      };
    }
  }
  // Last resort (should never happen): a ball near the middle and the white behind it.
  const c = [table.bounds.minX + table.bounds.w / 2, table.bounds.minY + table.bounds.h / 2];
  return { kind: 'pot', target: 1, other: null, blockers: [], text: TEXT.pot(1), layout: [{ id: 0, x: table.head[0], y: table.head[1] }, { id: 1, x: c[0], y: c[1] }], sol: { a: 0, p: 0.5, sy: 0 } };
}

module.exports = { KINDS, make, success };
