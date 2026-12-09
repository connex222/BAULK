'use strict';
// Rules checks with hand-made shot results.
const assert = require('assert');
const Rules = require('../lib/rules');
const { BY_ID } = require('../lib/tables');

const players = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1) }));
const result = (g, o) => {
  const potted = (o.potted || []).map(id => ({ id, pocket: o.pocket || 0 }));
  const gone = new Set(potted.map(p => p.id));
  return { potted, balls: g.balls.filter(b => !gone.has(b.id)), firstHit: o.firstHit === undefined ? 1 : o.firstHit, banked: o.banked || [], combos: [], events: o.events || [], railAfterHit: true };
};
function game(mode, n, extra) {
  const cfg = Rules.normaliseConfig({ mode, table: 'local', ...(extra || {}) });
  const g = Rules.newGame(cfg, players(n));
  Rules.startFrame(g, () => 0.3);
  return g;
}

// 8-ball: break, open table, groups, fouls, the black.
let g = game('eightball', 2);
assert.strictEqual(Rules.shooterId(g), 'p1');
assert.strictEqual(g.ballInHand, 'baulk');
let s = Rules.applyShot(g, result(g, { potted: [3], firstHit: 1 }));
assert(s.keepTurn, 'potting on the break keeps the turn');
assert(!g.groups.p1, 'table stays open after the break');
s = Rules.applyShot(g, result(g, { potted: [11], firstHit: 11 }));
assert.strictEqual(g.groups.p1, 'stripes'); assert.strictEqual(g.groups.p2, 'solids');
assert(s.keepTurn);
s = Rules.applyShot(g, result(g, { potted: [], firstHit: 2 }));
assert(s.foul, 'hitting the other group first is a foul');
assert.strictEqual(Rules.shooterId(g), 'p2'); assert.strictEqual(g.ballInHand, 'anywhere');
s = Rules.applyShot(g, result(g, { potted: [0], firstHit: 2 }));
assert(s.foul && /In-off/.test(s.reason)); assert(g.balls.some(b => b.id === 0), 'white comes back');
assert.strictEqual(Rules.shooterId(g), 'p1');
s = Rules.applyShot(g, result(g, { potted: [8], firstHit: 8 }));
assert(s.frameOver && g.over && g.winnerIds[0] === 'p2', 'black too early loses');

// 8-ball: clearing up then the black wins.
g = game('eightball', 2);
Rules.applyShot(g, result(g, { potted: [], firstHit: 1 }));      // p1 breaks, nothing
Rules.applyShot(g, result(g, { potted: [1], firstHit: 1 }));     // p2 takes solids
g.balls = g.balls.filter(b => b.id === 0 || b.id === 8 || b.id > 8);
s = Rules.applyShot(g, result(g, { potted: [8], firstHit: 8 }));
assert(s.frameOver && g.winnerIds[0] === 'p2', 'legal black wins');

// Teams when there are four players.
g = game('eightball', 4);
assert.deepStrictEqual(g.teams, { A: ['p1', 'p3'], B: ['p2', 'p4'] });
Rules.applyShot(g, result(g, { potted: [] }));
assert.strictEqual(Rules.shooterId(g), 'p2');
Rules.applyShot(g, result(g, { potted: [] }));
assert.strictEqual(Rules.shooterId(g), 'p3');

// Killer: lives, extra life for the black, elimination, re-rack.
g = game('killer', 3, { lives: 3 });
Rules.applyShot(g, result(g, { potted: [] }));
assert.strictEqual(g.lives.p1, 2);
Rules.applyShot(g, result(g, { potted: [8], firstHit: 8 }));
assert.strictEqual(g.lives.p2, 4, 'black gives an extra life');
g.lives.p3 = 1;
Rules.applyShot(g, result(g, { potted: [] }));
assert(g.out.p3, 'last life lost means out');
assert.strictEqual(Rules.shooterId(g), 'p1', 'turn skips players who are out');
g.balls = g.balls.filter(b => b.id === 0 || b.id === 5);
Rules.applyShot(g, result(g, { potted: [5], firstHit: 5 }));
assert.strictEqual(g.balls.length, 16, 're-rack when the table is empty');
g.lives.p2 = 1;
s = Rules.applyShot(g, result(g, { potted: [] }));
assert(s.frameOver && g.winnerIds[0] === 'p1');

// Pot Luck: face value, golden pocket doubles, foul costs 5, keep the turn after a pot.
g = game('potluck', 2);
g.golden = 2;
s = Rules.applyShot(g, result(g, { potted: [7], firstHit: 7, pocket: 2 }));
assert.strictEqual(g.scores.p1, 14); assert(s.keepTurn);
s = Rules.applyShot(g, result(g, { potted: [0], firstHit: 3 }));
assert.strictEqual(g.scores.p1, 9); assert.strictEqual(Rules.shooterId(g), 'p2');
g.balls = g.balls.filter(b => b.id === 0 || b.id === 15);
s = Rules.applyShot(g, result(g, { potted: [15], firstHit: 15, pocket: 1 }));
assert(s.frameOver && g.winnerIds[0] === 'p2', 'clearing the table ends the frame, highest score wins');

// Best of three carries on to the next frame.
g = game('killer', 2, { frames: 3, lives: 3 });
g.lives.p1 = 1; s = Rules.applyShot(g, result(g, { potted: [] }));
assert(s.frameOver && !g.over);
Rules.startFrame(g, () => 0.5);
assert.strictEqual(g.frameNo, 2); assert.strictEqual(Rules.shooterId(g), 'p2', 'breaks alternate');

// Tour mode walks through every table.
const tour = Rules.newGame(Rules.normaliseConfig({ mode: 'practice', table: 'tour', frames: 5 }), players(1));
const seen = []; for (let i = 0; i < 3; i++) { Rules.startFrame(tour); seen.push(tour.tableId); }
assert.deepStrictEqual(seen, ['local', 'round', 'honeycomb']);
assert(BY_ID.swiss.pockets.length === 10);
console.log('rules: OK');
// Pot Luck ends after its rounds even if balls are left.
{
  const g2 = game('potluck', 2);
  let s2 = null;
  for (let i = 0; i < 100 && !(s2 && s2.frameOver); i++) s2 = Rules.applyShot(g2, result(g2, { potted: [] }));
  assert(s2.frameOver, 'Pot Luck must end after ' + Rules.POTLUCK_ROUNDS + ' rounds');
  assert.strictEqual(g2.history.length, Rules.POTLUCK_ROUNDS * 2);
  console.log('rules: Pot Luck rounds OK');
}

// 9-Ball: lowest ball first, the 9 wins (even off another ball), a fouled 9 comes back.
{
  let g = game('nineball', 2);
  assert.deepStrictEqual(g.balls.filter(b => b.id).map(b => b.id).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  let s = Rules.applyShot(g, result(g, { potted: [], firstHit: 1 }));
  assert(!s.foul && Rules.shooterId(g) === 'p2');
  s = Rules.applyShot(g, result(g, { potted: [], firstHit: 4 }));
  assert(s.foul && /the 1 first/.test(s.reason), 'must hit the lowest first');
  s = Rules.applyShot(g, result(g, { potted: [9, 0], firstHit: 1 }));
  assert(s.foul && !s.frameOver && g.balls.some(b => b.id === 9), 'a 9 potted on a foul is spotted');
  s = Rules.applyShot(g, result(g, { potted: [9], firstHit: 1 }));
  assert(s.frameOver && g.winnerIds[0] === Rules.shooterId(g) || s.frameWinners.length === 1, 'legal 9 wins');
}
// Cut-Throat: balls shared out, potting theirs keeps the turn, last one with balls left wins.
{
  let g = game('cutthroat', 3);
  assert.deepStrictEqual(g.owned, { p1: [1, 2, 3, 4, 5], p2: [6, 7, 8, 9, 10], p3: [11, 12, 13, 14, 15] });
  g.breakShot = false;
  let s = Rules.applyShot(g, result(g, { potted: [7], firstHit: 7 }));
  assert(s.keepTurn, 'potting an opponent ball keeps the turn');
  s = Rules.applyShot(g, result(g, { potted: [2], firstHit: 2 }));
  assert(!s.keepTurn && Rules.shooterId(g) === 'p2', 'potting your own does not');
  s = Rules.applyShot(g, result(g, { potted: [11, 12, 13, 14, 15], firstHit: 11 }));
  assert(g.out.p3 && s.callouts.some(c => c.text === 'KNOCKED OUT!'));
  s = Rules.applyShot(g, result(g, { potted: [6, 7, 8, 9, 10].filter(id => g.balls.some(b => b.id === id)), firstHit: 1 }));
  assert(s.frameOver && s.frameWinners[0] === 'p1', 'last player with balls wins');
}
// Trick Shots: 3, 2, 1 points; three tries; next player gets the same layout.
{
  let g = game('trickshot', 2);
  const tr = g.trick, layout = JSON.stringify(g.balls);
  assert(tr && tr.sol && g.balls.some(b => b.id === tr.target) && !g.ballInHand);
  const fail = () => Rules.applyShot(g, result(g, { potted: [], firstHit: null }));
  fail(); fail();
  assert.strictEqual(g.trick.tries, 3); assert.strictEqual(JSON.stringify(g.balls), layout, 'each try starts from the same layout');
  const hit = { potted: [tr.target], firstHit: tr.kind === 'plant' ? tr.other : tr.target, banked: [tr.target] };
  let s = Rules.applyShot(g, result(g, hit));
  assert.strictEqual(s.points, 1); assert.strictEqual(g.scores.p1, 1); assert.strictEqual(Rules.shooterId(g), 'p2');
  s = Rules.applyShot(g, result(g, hit));
  assert.strictEqual(g.scores.p2, 3); assert(g.trick.pending, 'both done: the next trick is built');
  Rules.prepare(g); assert.strictEqual(g.trick.no, 2); assert(!g.trick.pending);
}
// Speed Pool: points per ball, time up passes to the next player on a fresh rack, then the frame ends.
{
  let g = game('speed', 2);
  let s = Rules.applyShot(g, result(g, { potted: [3, 4], firstHit: 1 }));
  assert(s.keepTurn && g.scores.p1 === 2);
  s = Rules.endVisit(g, null);
  assert.strictEqual(Rules.shooterId(g), 'p2'); assert.strictEqual(g.balls.length, 16); assert(g.breakShot);
  g.timeUp = true;
  s = Rules.applyShot(g, result(g, { potted: [5], firstHit: 1 }));
  assert(s.frameOver && s.frameWinners[0] === 'p1', 'most balls wins');
}
console.log('rules: 9-Ball, Cut-Throat, Trick Shots, Speed Pool OK');

for (const count of [3, 5, 7]) {
  const teamGame = game('eightball', count);
  const visits = [];
  for (let turn = 0; turn < count * 8; turn++) {
    visits.push(Rules.shooterId(teamGame));
    Rules.applyShot(teamGame, result(teamGame, {}));
  }
  for (const side of Object.values(teamGame.teams)) {
    visits.filter(id => side.includes(id)).forEach((id, i) => assert.strictEqual(id, side[i % side.length]));
  }
}
for (const mode of ['eightball', 'nineball']) {
  for (const rules of ['pub', 'league']) {
    const match = game(mode, 2, { rules });
    const dry = () => Rules.applyShot(match, { ...result(match, {}), railAfterHit: false });
    assert.strictEqual(dry().foul, false, 'break exempt');
    assert.strictEqual(dry().foul, rules === 'league', 'ordinary dry contact');
  }
}
const black = game('eightball', 2);
black.breakShot = false; black.groups.p1 = 'solids';
black.balls = black.balls.filter(b => !b.id || b.id >= 8);
const loss = Rules.applyShot(black, result(black, { firstHit: 8, potted: [0, 8] }));
assert.deepStrictEqual(loss.callouts.map(c => c.text), ['IN-OFF ON THE BLACK']);
assert.deepStrictEqual(loss.winnerIds, ['p2']);
