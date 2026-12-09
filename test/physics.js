'use strict';
// Physics checks: thousands of random shots on every table. No ball may leave a table except into a
// pocket, no two balls may end up overlapping, and every shot must finish.
const assert = require('assert');
const { TABLES, BY_ID, rackSpots, pointInPolygon, R, castAim } = require('../lib/tables');
const { simulate, powerToSpeed } = require('../lib/physics');
const Rules = require('../lib/rules');

let seed = 12345;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

let shots = 0, pots = 0, worst = 0, slow = 0;
for (const t of TABLES) {
  for (let game = 0; game < 6; game++) {
    let balls = Rules.rack(t, 'eightball', rnd);
    for (let n = 0; n < 25 && balls.length > 1; n++) {
      if (!balls.find(b => b.id === 0)) { const p = Rules.freeSpot(t, balls, t.head, 0); balls.push({ id: 0, x: p[0], y: p[1] }); }
      const cue = balls.find(b => b.id === 0);
      const others = balls.filter(b => b.id !== 0);
      const tgt = others[Math.floor(rnd() * others.length)];
      const a = Math.atan2(tgt.y - cue.y, tgt.x - cue.x) + (rnd() - 0.5) * 0.25;
      const t0 = Date.now();
      const res = simulate(t, balls, { dir: [Math.cos(a), Math.sin(a)], speed: powerToSpeed(n === 0 ? 1 : rnd()), side: rnd() * 2 - 1, top: rnd() * 2 - 1 });
      const ms = Date.now() - t0; worst = Math.max(worst, ms); if (res.duration > 21) slow++;
      shots++; pots += res.potted.length;
      assert.deepStrictEqual(res.events.filter(e => e.k === 'p').map(e => [e.id, e.pk, e.t]),
        res.potted.map(p => [p.id, p.pocket, p.t]), 'every scored pot has a playback event');
      for (const b of res.balls) {
        assert(pointInPolygon([b.x, b.y], t.outline) || nearPocket(t, b), t.id + ': ball ' + b.id + ' escaped the table at ' + b.x.toFixed(3) + ',' + b.y.toFixed(3));
        for (const ob of t.obstacles) assert(!pointInPolygon([b.x, b.y], ob.pts), t.id + ': ball ' + b.id + ' ended up inside an ' + ob.kind);
      }
      for (let i = 0; i < res.balls.length; i++) for (let j = i + 1; j < res.balls.length; j++) {
        const d = Math.hypot(res.balls[i].x - res.balls[j].x, res.balls[i].y - res.balls[j].y);
        assert(d > 2 * R - 0.002, t.id + ': balls ' + res.balls[i].id + ' and ' + res.balls[j].id + ' overlap');
      }
      balls = res.balls;
    }
  }
}
function nearPocket(t, b) { return t.pockets.some(p => Math.hypot(b.x - p.mid[0], b.y - p.mid[1]) < 0.12); }
console.log('physics: ' + shots + ' shots, ' + pots + ' balls potted, slowest ' + worst + ' ms, ' + slow + ' hit the time cap');
assert(pots > shots * 0.15, 'balls should go in reasonably often');
assert(worst < 1500, 'a shot took too long to compute');

// Follow, stun-ish and draw behave like the real thing.
const local = BY_ID.local;
// Where is the cue ball 0.8 s after a straight hit (before the object ball can come back)?
const cueAt = top => {
  const r = simulate(local, [{ id: 0, x: -0.3, y: 0 }, { id: 1, x: 0, y: 0 }], { dir: [1, 0], speed: 2.5, top });
  let x = -0.3;
  for (const f of r.frames.slice(0, 41)) for (let k = 0; k < f.length; k += 3) if (f[k] === 0) x = f[k + 1] / 1e4;
  return x;
};
assert(cueAt(1) > 0.1, 'top spin should follow through');
assert(cueAt(-1) < -0.3, 'back spin should screw back');
assert(Math.abs(cueAt(-0.25)) < 0.12, 'a touch of back spin should roughly stun');

// A dead-straight shot into a corner pocket goes in.
const corner = local.pockets[0];
const ob = { id: 5, x: corner.vertex[0] + 0.4, y: corner.vertex[1] + 0.4 };
const cueB = { id: 0, x: ob.x + 0.4, y: ob.y + 0.4 };
const straight = simulate(local, [cueB, ob], { dir: [-1, -1], speed: 2, top: 0 });
assert(straight.potted.some(p => p.id === 5), 'straight corner pot should drop');

// Aim guide sees the first ball.
const hit = castAim(local, [-0.5, 0], [1, 0], [{ id: 3, x: 0, y: 0 }]);
assert.strictEqual(hit.ball, 3);
assert(Math.abs(hit.point[0] - (-2 * R)) < 1e-6);

// Every rack fits on every table.
for (const t of TABLES) assert.strictEqual(rackSpots(t).length, 15);
// Playback: an object ball must not move on screen before the white (or another ball) reaches it,
// and at the moment of contact the two balls must be touching, at any power.
{
  const { buildTracks, at } = require('../lib/playback');
  const Rules = require('../lib/rules');
  let checked = 0;
  for (const t of TABLES) for (const power of [0.3, 1]) {
    const balls = Rules.rack(t, 'eightball');
    const cue = balls.find(b => b.id === 0), apex = balls.filter(b => b.id).sort((a, b) => Math.hypot(a.x - cue.x, a.y - cue.y) - Math.hypot(b.x - cue.x, b.y - cue.y))[0];
    const res = simulate(t, balls, { dir: [apex.x - cue.x, apex.y - cue.y], speed: require('../lib/physics').powerToSpeed(power), side: 0, top: 0 });
    const tracks = buildTracks(balls, res);
    for (const b of balls) {
      if (!b.id) continue;
      const firstKey = res.keys.find(k => k[1] === b.id || k[4] === b.id);
      if (!firstKey) continue;
      const tr = tracks.get(b.id);
      for (let s = 0; s < 40; s++) {
        const tt = firstKey[0] * 0.8 * s / 40, p = at(tr, tt);
        assert(Math.hypot(p[0] - b.x, p[1] - b.y) < 1.5e-3, t.id + ' ball ' + b.id + ' moved at ' + tt.toFixed(3) + 's before it was hit at ' + firstKey[0] + 's');
      }
      const pa = at(tracks.get(firstKey[1]), firstKey[0]), pb = at(tracks.get(firstKey[4]), firstKey[0]);
      assert(Math.abs(Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) - 2 * R) < 1e-3, 'balls touch at the moment of contact on ' + t.id);
      checked++;
    }
  }
  assert(checked > 100, 'checked enough balls (' + checked + ')');
}
console.log('physics: OK');
