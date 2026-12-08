'use strict';
/**
 * BAULK computer opponent.
 *
 * The bot thinks like a player: it lists the pots it can see (ball, pocket, ghost-ball line),
 * plays the most promising ones through the real physics engine, scores what would happen under
 * the real rules (pots, fouls, keeping the table, where the white ends up) and picks the best.
 * Then it adds human error for its skill level, so Easy misses plenty and Pro rarely does.
 * Thinking is spread across event-loop turns so other rooms never stall.
 */
const { BY_ID, R, castAim, canPlace, inBaulk } = require('./tables');
const { simulate, powerToSpeed } = require('./physics');
const Rules = require('./rules');

const SKILLS = {
  easy: { label: 'Easy', sims: 5, places: 6, aimErr: 0.04, powErr: 0.2, spin: false, look: 0, safety: false, recheck: 0 },
  pub: { label: 'Pub', sims: 14, places: 18, aimErr: 0.012, powErr: 0.08, spin: false, look: 0.4, safety: false, recheck: 2 },
  pro: { label: 'Pro', sims: 30, places: 36, aimErr: 0.0035, powErr: 0.03, spin: true, look: 1, safety: true, recheck: 4 }
};
const SKILL_IDS = Object.keys(SKILLS);

const yieldTurn = () => new Promise(res => setImmediate(res));
function gauss(rnd) { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// Seeded random for "what if" rule checks, so a test shot never changes the real game's luck.
function seeded(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/** Balls the shooter is allowed to aim at first. */
function legalTargets(g, me) {
  const obj = g.balls.filter(b => b.id !== 0);
  if (g.mode === 'nineball') { const low = Math.min(...obj.map(b => b.id)); return obj.filter(b => b.id === low); }
  if (g.mode === 'cutthroat' && !g.breakShot) { const theirs = obj.filter(b => !g.owned[me].includes(b.id)); return theirs.length ? theirs : obj; }
  if (g.mode !== 'eightball' || g.breakShot) return obj;
  const grp = g.groups[Rules.sideOf(g, me)];
  if (!grp) { const open = obj.filter(b => b.id !== 8); return open.length ? open : obj; }
  const mine = obj.filter(b => Rules.groupOf(b.id) === grp);
  return mine.length ? mine : obj.filter(b => b.id === 8);
}

/** Is the straight path from a to b free of other balls (except the listed ids)? */
function pathClear(a, b, balls, skip) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  if (L2 < 1e-9) return true;
  for (const o of balls) {
    if (skip.includes(o.id)) continue;
    const t = clamp(((o.x - a[0]) * dx + (o.y - a[1]) * dy) / L2, 0, 1);
    const px = a[0] + dx * t - o.x, py = a[1] + dy * t - o.y;
    if (px * px + py * py < (2 * R * 0.98) ** 2) return false;
  }
  return true;
}

/** Every sensible direct pot from a cue position, best first. */
function potLines(g, table, cue, me) {
  const out = [];
  const targets = legalTargets(g, me);
  for (const b of targets) {
    for (let k = 0; k < table.pockets.length; k++) {
      const pk = table.pockets[k];
      const aims = pk.kind === 'hole' ? [pk.hole] : [pk.mid, pk.hole];
      for (const aimPt of aims) {
        const to = [aimPt[0] - b.x, aimPt[1] - b.y], d = Math.hypot(to[0], to[1]);
        if (d < 1e-4) continue;
        const ghost = [b.x - to[0] / d * 2 * R, b.y - to[1] / d * 2 * R];
        const a = Math.atan2(ghost[1] - cue[1], ghost[0] - cue[0]);
        const hit = castAim(table, cue, [Math.cos(a), Math.sin(a)], g.balls);
        if (hit.ball !== b.id) continue;
        const cut = Math.cos(Math.atan2(to[1], to[0]) - a);
        if (cut < 0.22) continue;
        if (!pathClear([b.x, b.y], aimPt, g.balls, [b.id, 0])) continue;
        let value = 1;
        if (g.mode === 'potluck') value = 1 + b.id / 15 + (k === g.golden ? b.id / 15 : 0);
        if (g.mode === 'eightball' && b.id === 8) value = 1.5;
        const ease = cut * cut - d * 0.22 - hit.t * 0.12;
        const travel = hit.t + d / Math.max(cut, 0.35);
        out.push({ a, ball: b.id, pocket: k, ease, score: ease + value * 0.25, p: clamp(0.16 + travel * 0.17, 0.18, 0.85) });
      }
    }
  }
  out.sort((x, y) => y.score - x.score);
  return out;
}
const bestEase = (g, table, cue, me) => { const l = potLines(g, table, cue, me); return l.length ? l[0].ease : -1; };

/** Score a simulated shot under the real rules, from the shooter's point of view. */
function judge(g, table, me, res, sk, seed) {
  const sim = structuredClone(g);
  const sum = Rules.applyShot(sim, res, seeded(seed));
  if (sum.frameOver) return (sum.frameWinners || []).includes(me) ? 10000 : -10000;
  let score = 0;
  if (sum.foul) score -= g.mode === 'potluck' ? 120 : 160;
  if (g.mode === 'killer' && sim.lives[me] < g.lives[me]) score -= 220;
  if (g.mode === 'killer' && sim.lives[me] > g.lives[me]) score += 80;
  if (g.mode === 'potluck') score += (sum.points || 0) * 9;
  if (g.mode === 'speed') score += (sum.points || 0) * 60;
  if (g.mode === 'cutthroat') {
    // Fewer of mine gone is good; fewer of theirs left is good.
    const left = id => sim.owned[id].filter(n => sim.balls.some(b => b.id === n)).length;
    score += left(me) * 30 - g.order.filter(id => id !== me && !sim.out[id]).reduce((t, id) => t + left(id), 0) * 12;
  }
  const potted = sum.potted.filter(id => id !== 0).length;
  if (sum.keepTurn) {
    score += 150 + potted * 25;
    if (g.mode === 'eightball') {
      const grp = sim.groups[Rules.sideOf(sim, me)];
      if (grp) score += (7 - sim.balls.filter(b => Rules.groupOf(b.id) === grp).length) * 12;
    }
    if (sk.look) {
      const cue = sim.balls.find(b => b.id === 0);
      if (cue) score += sk.look * 90 * clamp(bestEase(sim, table, [cue.x, cue.y], me) + 0.4, -0.5, 1.4);
    }
  } else if (sk.safety && !sum.foul) {
    // Leave the next player nothing easy.
    const next = Rules.shooterId(sim), cue = sim.balls.find(b => b.id === 0);
    if (cue && next !== me) score -= 70 * clamp(bestEase(sim, table, [cue.x, cue.y], next) + 0.4, 0, 1.4);
  }
  return score;
}

function shotOf(line, top, side) { return { a: line.a, p: line.p, sx: side || 0, sy: top || 0 }; }
function run(table, g, s) { return simulate(table, g.balls, { dir: [Math.cos(s.a), Math.sin(s.a)], speed: powerToSpeed(s.p), side: s.sx, top: s.sy }); }

/** Where to put the white with ball in hand. */
function choosePlace(g, table, me, sk, rnd) {
  const cue = g.balls.find(b => b.id === 0);
  const ok = p => canPlace(table, p, g.balls, 0) && (g.ballInHand !== 'baulk' || inBaulk(table, p));
  if (g.breakShot) {
    // Break from near the usual spot, nudged a little for variety.
    for (let i = 0; i < 20; i++) {
      const p = [table.head[0] + (rnd() - 0.5) * 0.12 * (i ? 1 : 0), table.head[1] + (rnd() - 0.5) * 0.12 * (i ? 1 : 0)];
      if (ok(p)) return p;
    }
    return ok([cue.x, cue.y]) ? [cue.x, cue.y] : null;
  }
  const b = table.bounds;
  let best = null;
  for (let tries = 0, found = 0; tries < sk.places * 12 && found < sk.places; tries++) {
    const p = [b.minX + rnd() * b.w, b.minY + rnd() * b.h];
    if (!ok(p)) continue;
    found++;
    const e = bestEase(g, table, p, me);
    if (!best || e > best.e) best = { p, e };
  }
  if (best) return best.p;
  return ok([cue.x, cue.y]) ? [cue.x, cue.y] : null;
}

/**
 * Decide a whole turn. Resolves to { place: [x,y] | null, a, p, sx, sy, plan }.
 * `g` is the live game: it is only read, never changed.
 */
async function decide(g, skill, rnd) {
  rnd = rnd || Math.random;
  const sk = SKILLS[skill] || SKILLS.pub;
  const table = BY_ID[g.tableId];
  const me = Rules.shooterId(g);
  const view = structuredClone(g);
  let place = null;
  if (view.ballInHand) {
    place = choosePlace(view, table, me, sk, rnd);
    if (place) { const c = view.balls.find(b => b.id === 0); c.x = place[0]; c.y = place[1]; }
  }
  const cueBall = view.balls.find(b => b.id === 0);
  const cue = [cueBall.x, cueBall.y];
  const seed = Math.floor(rnd() * 1e9);

  // Trick shots come with a known way to do them; the computer tries that, with its usual wobble.
  if (view.mode === 'trickshot' && view.trick && view.trick.sol) {
    await yieldTurn();
    return finish({ a: view.trick.sol.a, p: view.trick.sol.p, sx: 0, sy: view.trick.sol.sy || 0 }, null, sk, rnd, 'trick');
  }

  // The break: hit the pack hard, square on, with a touch of variety.
  if (view.breakShot) {
    const targets = view.balls.filter(b => b.id !== 0);
    const cx = targets.reduce((s, b) => s + b.x, 0) / targets.length, cy = targets.reduce((s, b) => s + b.y, 0) / targets.length;
    const apex = targets.reduce((m, b) => Math.hypot(b.x - cue[0], b.y - cue[1]) < Math.hypot(m.x - cue[0], m.y - cue[1]) ? b : m, targets[0]);
    let best = null;
    const tries = Math.max(2, Math.round(sk.sims / 6));
    for (let i = 0; i < tries; i++) {
      const aimAt = i === 0 ? [apex.x, apex.y] : [apex.x + (cx - apex.x) * 0.2 + (rnd() - 0.5) * R, apex.y + (cy - apex.y) * 0.2 + (rnd() - 0.5) * R];
      const s = { a: Math.atan2(aimAt[1] - cue[1], aimAt[0] - cue[0]), p: 0.88 + rnd() * 0.12, sx: 0, sy: sk.spin ? -0.15 : 0 };
      const sc = judge(view, table, me, run(table, view, s), sk, seed);
      if (!best || sc > best.sc) best = { s, sc };
      await yieldTurn();
    }
    return finish(best.s, place, sk, rnd, 'break');
  }

  // Candidate pots, each tried with a few strengths (and spins for Pro).
  const lines = potLines(view, table, cue, me);
  const trials = [];
  for (const line of lines.slice(0, Math.max(2, Math.ceil(sk.sims / 3)))) {
    trials.push(shotOf(line, 0, 0));
    trials.push({ ...shotOf(line, 0, 0), p: clamp(line.p * 1.35, 0.2, 0.95) });
    if (sk.spin) { trials.push(shotOf(line, 0.55, 0)); trials.push(shotOf(line, -0.6, 0)); }
    else trials.push({ ...shotOf(line, 0, 0), p: clamp(line.p * 0.8, 0.15, 0.9) });
  }
  // Safeties / last resorts: just make a legal contact with each target ball.
  for (const b of legalTargets(view, me)) {
    const a = Math.atan2(b.y - cue[1], b.x - cue[0]);
    const hit = castAim(table, cue, [Math.cos(a), Math.sin(a)], view.balls);
    if (hit.ball === b.id) trials.push({ a, p: 0.35 + rnd() * 0.25, sx: 0, sy: 0, safety: true });
  }
  if (!trials.length) for (let i = 0; i < 6; i++) trials.push({ a: rnd() * Math.PI * 2, p: 0.5, sx: 0, sy: 0, safety: true });

  const scored = [];
  for (const s of trials) {
    if (scored.length >= sk.sims) break;
    scored.push({ s, sc: judge(view, table, me, run(table, view, s), sk, seed) });
    await yieldTurn();
  }
  scored.sort((x, y) => y.sc - x.sc);
  // Better players check their favourite shots still work if the cue arm wobbles a little,
  // which weeds out shots where the white only just stays out of a pocket.
  let best = scored[0];
  if (sk.recheck) {
    best = null;
    for (const c of scored.slice(0, sk.recheck)) {
      let total = c.sc;
      for (const k of [-1, 1]) {
        const s = { ...c.s, a: c.s.a + k * sk.aimErr * 1.6, p: clamp(c.s.p * (1 + k * sk.powErr), 0.08, 1) };
        total += judge(view, table, me, run(table, view, s), sk, seed);
        await yieldTurn();
      }
      const avg = total / 3;
      if (!best || avg > best.avg) best = { ...c, avg };
    }
  }
  return finish(best.s, place, sk, rnd, best.s.safety ? 'safety' : 'pot');
}

function finish(s, place, sk, rnd, plan) {
  // Human error: a slightly wobbly cue arm.
  const a = s.a + gauss(rnd) * sk.aimErr;
  const p = clamp(s.p * (1 + gauss(rnd) * sk.powErr), 0.08, 1);
  return { place, a, p, sx: s.sx || 0, sy: s.sy || 0, plan };
}

module.exports = { SKILLS, SKILL_IDS, decide, potLines, legalTargets };
