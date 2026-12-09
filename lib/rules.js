'use strict';
/*
 * BAULK game rules. Pure functions: given the game and a finished shot, decide fouls, turns,
 * scores and the fun call-outs. The server owns timing and networking.
 */
const { BY_ID, TABLES, rackSpots, canPlace, R } = require('./tables');
const Tricks = require('./tricks');

const MODES = {
  eightball: { id: 'eightball', name: '8-Ball', min: 2, max: 8, blurb: 'Spots or stripes, then the black. Teams if there are more than two of you.' },
  killer: { id: 'killer', name: 'Killer', min: 2, max: 8, blurb: 'Pot a ball every turn or lose a life. Pot the black for an extra life. Last one standing wins.' },
  potluck: { id: 'potluck', name: 'Pot Luck', min: 1, max: 8, blurb: 'Every ball scores its number. The golden pocket doubles it. Highest score after 8 rounds (or a clear table) wins.' },
  nineball: { id: 'nineball', name: '9-Ball', min: 2, max: 8, blurb: 'Balls 1 to 9. Always hit the lowest ball first. Whoever pots the 9 wins, even on a fluke.' },
  cutthroat: { id: 'cutthroat', name: 'Cut-Throat', min: 3, max: 5, blurb: 'The balls are shared out between you. Pot everyone else\'s. Last player with a ball still on the table wins.' },
  trickshot: { id: 'trickshot', name: 'Trick Shots', min: 1, max: 8, blurb: 'Five set-up challenges, three tries each. 3 points first time, 2 then 1. Great on your own.' },
  speed: { id: 'speed', name: 'Speed Pool', min: 1, max: 8, blurb: 'One minute each on a fresh rack. Pot as many as you can before the clock runs out.' },
  practice: { id: 'practice', name: 'Free Play', min: 1, max: 8, blurb: 'No rules. Take turns, try trick shots, learn the tables.' }
};
const TABLE_CHOICES = ['random', 'tour'].concat(TABLES.map(t => t.id));
const OPTIONS = {
  frames: [1, 3, 5],
  lives: [3, 5],
  table: TABLE_CHOICES
};
const POTLUCK_ROUNDS = 8;
const TRICKS_PER_FRAME = 5, TRICK_TRIES = 3;
const SPEED_VISIT_MS = 60000;
const SOLIDS = [1, 2, 3, 4, 5, 6, 7], STRIPES = [9, 10, 11, 12, 13, 14, 15];
const groupOf = id => id === 8 ? 'black' : id >= 1 && id <= 7 ? 'solids' : id >= 9 ? 'stripes' : 'cue';

function normaliseConfig(c, playerCount) {
  c = c || {};
  let mode = MODES[c.mode] ? c.mode : 'eightball';
  const frames = OPTIONS.frames.includes(+c.frames) ? +c.frames : 1;
  const lives = OPTIONS.lives.includes(+c.lives) ? +c.lives : 3;
  const table = TABLE_CHOICES.includes(c.table) ? c.table : 'local';
  return { mode, frames, lives, table, rules: c.rules === 'league' ? 'league' : 'pub' };
}

/* ------------------------------------------------------------------ racks */
function rack(table, mode, rnd) {
  rnd = rnd || Math.random;
  const spots = rackSpots(table);
  if (mode === 'nineball') {
    // A diamond: the 1 at the front, the 9 in the middle, the rest anywhere.
    const where = [0, 1, 2, 3, 4, 5, 7, 8, 12];
    const rest = [2, 3, 4, 5, 6, 7, 8].sort(() => rnd() - 0.5);
    const ids = where.map((_, i) => i === 0 ? 1 : i === 4 ? 9 : rest.pop());
    return [{ id: 0, x: table.head[0], y: table.head[1] }].concat(where.map((w, i) => ({ id: ids[i], x: +(spots[w][0] + (rnd() - 0.5) * 0.0003).toFixed(5), y: +(spots[w][1] + (rnd() - 0.5) * 0.0003).toFixed(5) })));
  }
  // 8 in the middle of the third row, one spot and one stripe on the back corners.
  const order = new Array(15);
  order[4] = 8;
  const pool = SOLIDS.concat(STRIPES);
  const takeFrom = (arr) => { const i = Math.floor(rnd() * arr.length); return arr.splice(i, 1)[0]; };
  const solids = SOLIDS.slice(), stripes = STRIPES.slice();
  const flip = rnd() < 0.5;
  order[10] = flip ? takeFrom(solids) : takeFrom(stripes);
  order[14] = flip ? takeFrom(stripes) : takeFrom(solids);
  const rest = solids.concat(stripes);
  for (let i = 0; i < 15; i++) if (order[i] == null) order[i] = rest.splice(Math.floor(rnd() * rest.length), 1)[0];
  void pool;
  const balls = [{ id: 0, x: table.head[0], y: table.head[1] }];
  spots.forEach((p, i) => balls.push({ id: order[i], x: +(p[0] + (rnd() - 0.5) * 0.0003).toFixed(5), y: +(p[1] + (rnd() - 0.5) * 0.0003).toFixed(5) }));
  return balls;
}

function pickTable(config, frameNo, rnd) {
  if (BY_ID[config.table]) return config.table;
  if (config.table === 'tour') return TABLES[(frameNo - 1) % TABLES.length].id;
  return TABLES[Math.floor((rnd || Math.random)() * TABLES.length)].id;
}

/* ------------------------------------------------------------- new frame */
function newGame(config, players) {
  const ids = players.map(p => p.id);
  const g = {
    mode: config.mode, config, frameNo: 0, frameWins: Object.fromEntries(ids.map(id => [id, 0])),
    order: ids.slice(), teams: null, over: false, winnerIds: null, shotNo: 0, history: []
  };
  if (config.mode === 'eightball' && ids.length > 2) {
    // Alternate join order into two teams; play alternates team to team.
    const A = ids.filter((_, i) => i % 2 === 0), B = ids.filter((_, i) => i % 2 === 1);
    g.teams = { A, B };
    g.order = [];
    for (let i = 0; i < Math.max(A.length, B.length); i++) { if (A[i]) g.order.push(A[i]); if (B[i]) g.order.push(B[i]); }
  }
  g.breaker = 0;
  return g;
}

function startFrame(g, rnd) {
  g.frameNo++;
  g.tableId = pickTable(g.config, g.frameNo + (g.tourOffset || 0), rnd);
  const table = BY_ID[g.tableId];
  g.balls = rack(table, g.mode, rnd);
  g.turn = g.breaker % g.order.length;
  g.breaker++;
  g.lastTeamShooter = {};
  g.breakShot = true;
  g.ballInHand = 'baulk';
  g.groups = {};          // side key -> 'solids' | 'stripes'
  g.lives = {}; g.scores = {}; g.out = {};
  for (const id of g.order) { g.lives[id] = g.config.lives; g.scores[id] = 0; g.out[id] = false; }
  g.golden = g.mode === 'potluck' ? pickGolden(table, rnd) : null;
  g.frameOver = false;
  g.lastShot = null;
  g.round = 1;
  g.owned = g.mode === 'cutthroat' ? shareOut(g.order) : null;
  g.visited = {}; g.visitNo = 0; g.timeUp = false;
  g.trick = null;
  if (g.mode === 'trickshot') { g.trick = { no: 1, tries: 1, done: {}, pending: true }; g.turn = 0; prepare(g, rnd); }
  return g;
}
/** Cut-Throat: balls 1-15 shared out in runs, e.g. three players get 1-5, 6-10 and 11-15. */
function shareOut(order) {
  const n = order.length, out = {};
  let next = 1;
  order.forEach((id, i) => { const k = Math.floor(15 / n) + (i < 15 % n ? 1 : 0); out[id] = Array.from({ length: k }, (_, j) => next + j); next += k; });
  return out;
}
/** Expensive set-up the rules leave for later (so a computer player's "what if" checks stay quick). */
function prepare(g, rnd) {
  if (g.mode !== 'trickshot' || !g.trick || !g.trick.pending) return;
  const ch = Tricks.make(BY_ID[g.tableId], g.trick.no, rnd);
  Object.assign(g.trick, ch, { pending: false });
  g.balls = ch.layout.map(b => ({ ...b }));
  g.breakShot = false; g.ballInHand = false;
}
function pickGolden(table, rnd) { return Math.floor((rnd || Math.random)() * table.pockets.length); }

/* --------------------------------------------------------------- helpers */
const sideOf = (g, id) => g.mode !== 'eightball' ? id : (g.teams ? (g.teams.A.includes(id) ? 'A' : 'B') : id);
const shooterId = g => g.order[g.turn];
function opponentsSide(g, id) {
  if (g.teams) return sideOf(g, id) === 'A' ? 'B' : 'A';
  return g.order.find(x => x !== id);
}
function nextTurn(g) {
  if (g.teams) {
    const me = shooterId(g), side = sideOf(g, me), other = opponentsSide(g, me);
    g.lastTeamShooter[side] = me;
    const roster = g.teams[other], previous = roster.indexOf(g.lastTeamShooter[other]);
    for (let step = 1; step <= roster.length; step++) {
      const id = roster[(previous + step) % roster.length];
      if (!g.out[id]) { g.turn = g.order.indexOf(id); return; }
    }
    return;
  }
  const n = g.order.length;
  for (let k = 1; k <= n; k++) {
    const i = (g.turn + k) % n;
    const id = g.order[i];
    if (g.out[id]) continue;
    if (g.mode === 'eightball' && sideOf(g, id) === sideOf(g, shooterId(g))) continue;
    if (i <= g.turn) g.round = (g.round || 1) + 1;
    g.turn = i; return;
  }
}
function remaining(g, group) { return g.balls.filter(b => groupOf(b.id) === group).length; }
function objectBalls(g) { return g.balls.filter(b => b.id !== 0); }

/** A free spot for a ball near p (used to put the black back after the break, or the cue ball). */
function freeSpot(table, balls, p, id) {
  if (canPlace(table, p, balls, id)) return p;
  for (let r = 2 * R; r < 1.2; r += R) for (let a = 0; a < 24; a++) {
    const q = [p[0] + r * Math.cos(a * Math.PI / 12), p[1] + r * Math.sin(a * Math.PI / 12)];
    if (canPlace(table, q, balls, id)) return q;
  }
  return p;
}

/* -------------------------------------------------------------- the shot */
/**
 * Apply a finished shot. Mutates g. Returns a summary for the TV and phones:
 * { shooter, foul, reason, potted:[ids], callouts:[{text, kind}], keepTurn, frameOver, winnerIds }
 */
function applyShot(g, res, rnd) {
  const table = BY_ID[g.tableId];
  const me = shooterId(g);
  const mySide = sideOf(g, me);
  const potIds = res.potted.map(p => p.id);
  const objPots = res.potted.filter(p => p.id !== 0);
  const cueIn = potIds.includes(0);
  const callouts = [];
  const sum = { shooter: me, shotNo: g.shotNo, foul: false, reason: '', potted: potIds, callouts, keepTurn: false, frameOver: false, winnerIds: null, points: 0 };
  g.balls = res.balls.map(b => ({ id: b.id, x: b.x, y: b.y }));
  const wasBreak = g.breakShot;
  g.breakShot = false;
  g.ballInHand = false;

  // Fun call-outs that any mode can earn.
  if (objPots.length >= 4) callouts.push({ text: 'WHAT A SHOT!', kind: 'huge' });
  else if (objPots.length === 3) callouts.push({ text: 'TREBLE!', kind: 'big' });
  else if (objPots.length === 2) callouts.push({ text: 'DOUBLE!', kind: 'big' });
  if (res.banked.some(id => potIds.includes(id))) callouts.push({ text: 'BANK SHOT!', kind: 'big' });
  if (res.combos.some(id => potIds.includes(id))) callouts.push({ text: 'PLANT!', kind: 'big' });
  if (!objPots.length && res.events.some(e => e.k === 'j')) callouts.push({ text: 'RATTLED THE JAWS', kind: 'groan' });

  // Basic fouls shared by every mode with rules.
  let foul = false, reason = '';
  if (cueIn) { foul = true; reason = 'In-off! The white went down.'; }
  else if (res.firstHit === null) { foul = true; reason = 'Missed everything.'; }

  if (!foul && !wasBreak && g.config.rules === 'league' &&
      ['eightball', 'nineball'].includes(g.mode) && !objPots.length && !res.railAfterHit) {
    foul = true; reason = 'No pot or cushion after contact.';
  }

  if (g.mode === 'practice') {
    sum.foul = false;
    if (cueIn) callouts.push({ text: 'IN-OFF', kind: 'groan' });
    if (cueIn) { g.ballInHand = 'anywhere'; g.balls.push(spotCue(table, g.balls)); }
    if (!objectBalls(g).length) { g.balls = rack(table, g.mode, rnd); g.breakShot = true; g.ballInHand = 'baulk'; callouts.push({ text: 'TABLE CLEARED', kind: 'huge' }); }
    nextTurn(g);
    return finish(g, sum);
  }

  if (g.mode === 'eightball') {
    const myGroup = g.groups[mySide] || null;
    const eightDown = potIds.includes(8);
    if (!foul && !wasBreak) {
      const first = groupOf(res.firstHit);
      if (myGroup) {
        const clearedBefore = remaining({ balls: res.balls.concat(res.potted.map(p => ({ id: p.id }))) }, myGroup) === 0;
        const want = clearedBefore ? 'black' : myGroup;
        if (first !== want) { foul = true; reason = want === 'black' ? 'You had to hit the black first.' : 'Wrong ball first. You are on ' + myGroup + '.'; }
      } else if (first === 'black') { foul = true; reason = 'You cannot hit the black first on an open table.'; }
    }
    if (eightDown) {
      if (wasBreak) {
        // Friendly rule: the black goes back on its spot.
        const p = freeSpot(table, g.balls, rackSpots(table)[4], 8);
        g.balls.push({ id: 8, x: p[0], y: p[1] });
        callouts.push({ text: 'BLACK ON THE BREAK! Back on the spot', kind: 'big' });
      } else {
        const own = g.groups[mySide];
        const clearedBefore = own && remaining({ balls: res.balls.concat(res.potted.filter(p => p.id !== 8).map(p => ({ id: p.id }))) }, own) === 0;
        if (!foul && clearedBefore) {
          callouts.push({ text: 'GAME SHOT!', kind: 'huge' });
          return endFrame(g, sum, winnersFor(g, mySide));
        }
        sum.foul = true; sum.reason = foul ? reason + ' And the black went down.' : 'Black potted too early.';
        callouts.length = 0;
        const verdict = cueIn ? 'IN-OFF ON THE BLACK' : clearedBefore ? 'FOUL ON THE BLACK' : 'BLACK TOO EARLY!';
        callouts.push({ text: verdict, kind: 'groan' });
        return endFrame(g, sum, winnersFor(g, opponentsSide(g, me)));
      }
    }
    // Assign groups on the first legal pot after the break.
    if (!foul && !myGroup && !wasBreak) {
      const firstPot = objPots.find(p => p.id !== 8);
      if (firstPot) {
        const grp = groupOf(firstPot.id);
        g.groups[mySide] = grp;
        g.groups[opponentsSide(g, me)] = grp === 'solids' ? 'stripes' : 'solids';
        callouts.push({ text: 'ON ' + grp.toUpperCase(), kind: 'info' });
      }
    }
    const own = g.groups[mySide];
    const goodPot = objPots.some(p => p.id !== 8 && (!own || groupOf(p.id) === own || wasBreak));
    if (foul) {
      sum.foul = true; sum.reason = reason;
      if (cueIn) g.balls.push(spotCue(table, g.balls));
      callouts.push({ text: 'FOUL', kind: 'foul' });
      nextTurn(g);
      g.ballInHand = 'anywhere';
    } else if (goodPot) {
      sum.keepTurn = true;
      if (own && remaining(g, own) === 0) callouts.push({ text: 'ON THE BLACK', kind: 'info' });
    } else {
      if (!objPots.length && !callouts.length) callouts.push({ text: 'NO POT', kind: 'quiet' });
      nextTurn(g);
    }
    return finish(g, sum);
  }

  if (g.mode === 'killer') {
    const got8 = potIds.includes(8);
    if (cueIn) g.balls.push(spotCue(table, g.balls));
    if (foul || !objPots.length) {
      g.lives[me]--;
      sum.foul = foul; sum.reason = foul ? reason : 'No pot. That is a life gone.';
      callouts.push({ text: g.lives[me] <= 0 ? 'KILLED!' : foul ? 'FOUL: LIFE LOST' : 'LIFE LOST', kind: 'groan' });
      if (g.lives[me] <= 0) g.out[me] = true;
    } else if (got8) {
      g.lives[me] = Math.min(g.config.lives + 2, g.lives[me] + 1);
      callouts.push({ text: 'BLACK = EXTRA LIFE!', kind: 'big' });
    } else if (!callouts.length) callouts.push({ text: 'SAFE', kind: 'info' });
    const alive = g.order.filter(id => !g.out[id]);
    if (alive.length <= 1) {
      callouts.push({ text: 'LAST ONE STANDING!', kind: 'huge' });
      return endFrame(g, sum, alive.length ? alive : [me]);
    }
    if (objectBalls(g).length <= 1) {
      g.balls = rack(table, g.mode, rnd); g.breakShot = true;
      callouts.push({ text: 'RE-RACK!', kind: 'info' });
    }
    nextTurn(g);
    if (foul) g.ballInHand = 'anywhere';
    if (g.breakShot) g.ballInHand = 'baulk';
    return finish(g, sum);
  }

  if (g.mode === 'nineball') {
    const before = res.balls.concat(res.potted).map(b => b.id).filter(id => id !== 0);
    const lowest = Math.min(...before);
    if (!foul && res.firstHit !== lowest) { foul = true; reason = 'You had to hit the ' + lowest + ' first.'; }
    const nineDown = potIds.includes(9);
    if (nineDown && !foul) {
      callouts.push({ text: 'GAME SHOT!', kind: 'huge' });
      return endFrame(g, sum, [me]);
    }
    if (cueIn) g.balls.push(spotCue(table, g.balls));
    if (nineDown) {
      const p = freeSpot(table, g.balls, table.foot, 9);
      g.balls.push({ id: 9, x: p[0], y: p[1] });
      callouts.push({ text: 'NINE BACK ON THE SPOT', kind: 'info' });
    }
    if (foul) {
      sum.foul = true; sum.reason = reason;
      callouts.push({ text: 'FOUL', kind: 'foul' });
      nextTurn(g); g.ballInHand = 'anywhere';
    } else if (objPots.length) sum.keepTurn = true;
    else { if (!callouts.length) callouts.push({ text: 'NO POT', kind: 'quiet' }); nextTurn(g); }
    return finish(g, sum);
  }

  if (g.mode === 'cutthroat') {
    if (cueIn) g.balls.push(spotCue(table, g.balls));
    const ownerOf = id => g.order.find(p => g.owned[p].includes(id));
    const onTable = new Set(g.balls.map(b => b.id));
    for (const id of g.order) {
      if (!g.out[id] && !g.owned[id].some(b => onTable.has(b))) { g.out[id] = true; callouts.push({ text: 'KNOCKED OUT!', kind: id === me ? 'groan' : 'big' }); }
    }
    const alive = g.order.filter(id => !g.out[id]);
    if (alive.length <= 1) {
      callouts.push({ text: 'LAST ONE STANDING!', kind: 'huge' });
      return endFrame(g, sum, alive.length ? alive : [me]);
    }
    const hitOthers = objPots.some(p => ownerOf(p.id) !== me);
    if (foul) {
      sum.foul = true; sum.reason = reason;
      callouts.push({ text: 'FOUL', kind: 'foul' });
      nextTurn(g); g.ballInHand = 'anywhere';
    } else if (hitOthers && !g.out[me]) sum.keepTurn = true;
    else { if (!objPots.length && !callouts.length) callouts.push({ text: 'NO POT', kind: 'quiet' }); nextTurn(g); }
    return finish(g, sum);
  }

  if (g.mode === 'trickshot') {
    const tr = g.trick, ok = Tricks.success(tr, res);
    const pts = ok ? TRICK_TRIES + 1 - tr.tries : 0;
    sum.foul = false; sum.points = pts;
    if (ok) { g.scores[me] += pts; callouts.push({ text: 'NAILED IT!', kind: 'huge' }); callouts.push({ text: '+' + pts, kind: 'points' }); }
    else callouts.push({ text: tr.tries < TRICK_TRIES ? 'MISSED' : 'OUT OF TRIES', kind: 'quiet' });
    if (ok || tr.tries >= TRICK_TRIES) {
      tr.done[me] = true; tr.tries = 1;
      const n = g.order.length;
      let nextI = -1;
      for (let k = 1; k <= n; k++) { const i = (g.turn + k) % n; if (!tr.done[g.order[i]]) { nextI = i; break; } }
      if (nextI >= 0) g.turn = nextI;
      else if (tr.no >= TRICKS_PER_FRAME) {
        const best = Math.max(...g.order.map(id => g.scores[id]));
        callouts.push({ text: 'TRICKS DONE!', kind: 'huge' });
        return endFrame(g, sum, g.order.filter(id => g.scores[id] === best));
      } else { tr.no++; tr.done = {}; tr.pending = true; g.turn = 0; callouts.push({ text: 'NEXT TRICK', kind: 'info' }); }
    } else tr.tries++;
    if (!tr.pending) g.balls = tr.layout.map(b => ({ ...b }));
    g.ballInHand = false; g.breakShot = false;
    return finish(g, sum);
  }

  if (g.mode === 'speed') {
    if (cueIn) { g.balls.push(spotCue(table, g.balls)); g.ballInHand = 'anywhere'; callouts.push({ text: 'IN-OFF', kind: 'groan' }); }
    const pts = objPots.length;
    g.scores[me] += pts; sum.points = pts;
    if (pts) callouts.push({ text: '+' + pts, kind: 'points' });
    if (!objectBalls(g).length) { g.balls = rack(table, g.mode, rnd); g.breakShot = true; g.ballInHand = 'baulk'; callouts.push({ text: 'RE-RACK!', kind: 'info' }); }
    if (g.timeUp) return endVisit(g, sum, rnd);
    sum.keepTurn = true;
    return finish(g, sum);
  }

  // Pot Luck.
  let pts = 0;
  for (const p of objPots) {
    const gold = p.pocket === g.golden;
    pts += p.id * (gold ? 2 : 1);
    if (gold) callouts.push({ text: 'GOLDEN POCKET! ×2', kind: 'gold' });
  }
  if (foul) {
    sum.foul = true; sum.reason = reason + ' Minus 5.';
    pts = -5;
    if (cueIn) g.balls.push(spotCue(table, g.balls));
    callouts.push({ text: 'FOUL −5', kind: 'foul' });
  }
  g.scores[me] = Math.max(0, g.scores[me] + pts);
  sum.points = pts;
  if (pts > 0) callouts.push({ text: '+' + pts, kind: 'points' });
  if (!objectBalls(g).length) {
    const best = Math.max(...g.order.map(id => g.scores[id]));
    callouts.push({ text: 'TABLE CLEARED!', kind: 'huge' });
    return endFrame(g, sum, g.order.filter(id => g.scores[id] === best));
  }
  if (!foul && objPots.length) sum.keepTurn = true;
  else { nextTurn(g); if (foul) g.ballInHand = 'anywhere'; }
  if (objPots.length) g.golden = pickGolden(table, rnd);
  if (g.round > POTLUCK_ROUNDS) {
    const best = Math.max(...g.order.map(id => g.scores[id]));
    callouts.push({ text: 'TIME! LAST ROUND DONE', kind: 'huge' });
    return endFrame(g, sum, g.order.filter(id => g.scores[id] === best));
  }
  return finish(g, sum);
}

/**
 * Speed Pool: the shooter's minute is up. Called by the rules after a shot that ended in overtime,
 * or by the server's clock between shots (then with no shot summary).
 */
function endVisit(g, sum, rnd) {
  const me = shooterId(g);
  if (!sum) { g.shotNo++; sum = { shooter: me, shotNo: g.shotNo, foul: false, reason: '', potted: [], callouts: [], keepTurn: false, frameOver: false, winnerIds: null, points: 0 }; }
  g.timeUp = false; g.visited[me] = true; g.visitNo++;
  sum.callouts.push({ text: "TIME'S UP!", kind: 'big' });
  const left = g.order.filter(id => !g.visited[id]);
  if (!left.length) {
    const best = Math.max(...g.order.map(id => g.scores[id]));
    return endFrame(g, sum, g.order.filter(id => g.scores[id] === best));
  }
  g.turn = g.order.indexOf(left[0]);
  g.balls = rack(BY_ID[g.tableId], g.mode, rnd); g.breakShot = true; g.ballInHand = 'baulk';
  return finish(g, sum);
}

function spotCue(table, balls) {
  const p = freeSpot(table, balls, table.head, 0);
  return { id: 0, x: p[0], y: p[1] };
}
function winnersFor(g, side) {
  if (g.teams && (side === 'A' || side === 'B')) return g.teams[side].slice();
  return [side];
}
function endFrame(g, sum, winnerIds) {
  sum.frameOver = true;
  sum.frameWinners = winnerIds;
  g.frameOver = true;
  for (const id of winnerIds) g.frameWins[id] = (g.frameWins[id] || 0) + 1;
  const need = Math.floor(g.config.frames / 2) + 1;
  const top = Math.max(...Object.values(g.frameWins));
  if (top >= need || g.frameNo >= g.config.frames) {
    g.over = true;
    g.winnerIds = Object.keys(g.frameWins).filter(id => g.frameWins[id] === top);
    sum.winnerIds = g.winnerIds;
  }
  return finish(g, sum);
}
function finish(g, sum) {
  g.lastShot = sum;
  g.history.push({ shotNo: sum.shotNo, shooter: sum.shooter, potted: sum.potted, foul: sum.foul });
  if (g.history.length > 50) g.history.shift();
  return sum;
}

/** What the shooter must hit next, for the phone and TV hints. */
function target(g) {
  if (!g || g.frameOver) return '';
  const me = shooterId(g);
  if (g.mode === 'eightball') {
    const grp = g.groups[sideOf(g, me)];
    if (g.breakShot) return 'Break!';
    if (!grp) return 'Open table: pot any ball (not the black)';
    if (remaining(g, grp) === 0) return 'On the black';
    return 'On ' + grp;
  }
  if (g.mode === 'killer') return g.breakShot ? 'Break, and pot one to stay safe' : 'Pot any ball or lose a life';
  if (g.mode === 'potluck') return 'Round ' + Math.min(g.round, POTLUCK_ROUNDS) + ' of ' + POTLUCK_ROUNDS + ' · golden pocket doubles it';
  if (g.mode === 'nineball') { const low = Math.min(...g.balls.filter(b => b.id).map(b => b.id)); return g.breakShot ? 'Break! Hit the 1 first' : 'On the ' + low + (low === 9 ? ': pot it to win' : ''); }
  if (g.mode === 'cutthroat') { const mine = g.owned[me]; return g.breakShot ? 'Break!' : 'Pot their balls, not your ' + mine[0] + '–' + mine[mine.length - 1]; }
  if (g.mode === 'trickshot') return g.trick ? 'Trick ' + g.trick.no + ' of ' + TRICKS_PER_FRAME + ' · ' + g.trick.text + ' · try ' + g.trick.tries + ' of ' + TRICK_TRIES : '';
  if (g.mode === 'speed') return g.breakShot ? 'Break! Then pot as many as you can' : 'Pot as many as you can!';
  return 'Free play';
}

module.exports = { POTLUCK_ROUNDS, TRICKS_PER_FRAME, TRICK_TRIES, SPEED_VISIT_MS, prepare, nextTurn, endVisit, MODES, OPTIONS, normaliseConfig, newGame, startFrame, applyShot, shooterId, sideOf, target, groupOf, rack, freeSpot };
