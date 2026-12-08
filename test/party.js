'use strict';
// Party test: starts the real server, joins bot phones over WebSockets and plays every mode to a
// winner on random tables. Bots aim like a decent pub player: pick a ball and a pocket, hit the ghost ball.
const assert = require('assert');
const { spawn } = require('child_process');
const path = require('path');
const WebSocket = require('ws');
const { BY_ID, R, castAim } = require('../lib/tables');
const Rules = require('../lib/rules');

const PORT = 3000 + Math.floor(Math.random() * 2000) + 2000;
const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, BAULK_SPEED: '60' }, stdio: ['ignore', 'pipe', 'inherit'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = 'ws://localhost:' + PORT;

function client() {
  const ws = new WebSocket(URL);
  const c = { ws, msgs: [], state: null, id: null, on: {} };
  ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'state') c.state = m; if (m.t === 'joined') c.id = m.id; if (m.t === 'hosted') c.code = m.code; c.msgs.push(m); });
  c.send = m => ws.send(JSON.stringify(m));
  c.ready = new Promise(r => ws.on('open', r));
  return c;
}
async function until(fn, ms, what) { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) throw new Error('Timed out: ' + what); await sleep(10); } }

function chooseShot(g) {
  const t = BY_ID[g.tableId];
  const cue = g.balls.find(b => b.id === 0);
  const me = g.shooter, grp = g.groups && g.groups[me];
  let legal = g.balls.filter(b => b.id !== 0);
  if (g.mode === 'eightball' && !g.breakShot) {
    const mine = legal.filter(b => grp ? Rules.groupOf(b.id) === grp : b.id !== 8);
    legal = mine.length ? mine : legal.filter(b => b.id === 8);
  }
  if (g.mode === 'nineball') { const low = Math.min(...legal.map(b => b.id)); legal = legal.filter(b => b.id === low); }
  let best = null;
  for (const b of legal) for (const pk of t.pockets) {
    const to = [pk.hole[0] - b.x, pk.hole[1] - b.y], d = Math.hypot(to[0], to[1]);
    const ghost = [b.x - to[0] / d * 2 * R, b.y - to[1] / d * 2 * R];
    const a = Math.atan2(ghost[1] - cue.y, ghost[0] - cue.x);
    const hit = castAim(t, [cue.x, cue.y], [Math.cos(a), Math.sin(a)], g.balls);
    if (hit.ball !== b.id) continue;
    const cut = Math.cos(Math.atan2(to[1], to[0]) - a);
    if (cut < 0.3) continue;
    const score = cut - d * 0.2 - hit.t * 0.1;
    if (!best || score > best.score) best = { a, score, p: Math.min(0.9, 0.25 + (d + hit.t) * 0.18) };
  }
  if (!best || g.breakShot) { const b = legal[0] || g.balls.find(x => x.id !== 0); return { a: Math.atan2(b.y - cue.y, b.x - cue.x), p: g.breakShot ? 1 : 0.5 }; }
  return { a: best.a + (Math.random() - 0.5) * 0.02, p: best.p };
}

let totalBotShots = 0;
async function playMatch(mode, n, config, bots) {
  bots = bots || [];
  const tv = client(); await tv.ready; tv.send({ t: 'host' });
  await until(() => tv.code, 2000, 'room');
  const phones = [];
  for (let i = 0; i < n; i++) { const p = client(); await p.ready; p.send({ t: 'join', code: tv.code, name: 'Bot' + (i + 1) }); await until(() => p.id, 2000, 'join'); phones.push(p); }
  await until(() => phones[0].state && phones[0].state.players.length === n, 2000, 'all joined');
  const cap = phones[0];
  for (const skill of bots) cap.send({ t: 'addBot', skill });
  await until(() => cap.state.players.length === n + bots.length, 2000, 'bots seated');
  assert.deepStrictEqual(cap.state.players.filter(p => p.bot).map(p => p.bot), bots, 'bots have the asked skill');
  cap.send({ t: 'config', config: { mode, ...config } });
  await sleep(30);
  cap.send({ t: 'start' });
  let shots = 0, botShots = 0, frames = new Set();
  while (true) {
    await until(() => cap.state && ['aim', 'matchEnd'].includes(cap.state.phase), 20000, mode + ' turn (phase ' + (cap.state && cap.state.phase) + ')');
    const s = cap.state;
    if (s.phase === 'matchEnd') break;
    const g = s.game; frames.add(g.frameNo);
    const me = phones.find(p => p.id === g.shooter);
    if (!me) {
      // A computer player's turn: it must take its shot on its own.
      assert(cap.state.players.find(p => p.id === g.shooter).bot, 'shooter must be a player or a bot');
      const before = g.shotNo;
      await until(() => cap.state.game && cap.state.game.shotNo > before && cap.state.phase !== 'rolling', 20000, 'bot shot');
      shots++; botShots++;
      continue;
    }
    if (g.ballInHand) {
      // Try the head spot area until the server accepts it.
      const t = BY_ID[g.tableId];
      me.send({ t: 'place', x: t.head[0] - t.rackDir[0] * 0.05, y: t.head[1] - t.rackDir[1] * 0.05, final: true });
      await sleep(20);
    }
    const shot = chooseShot(cap.state.game);
    const before = cap.state.game.shotNo;
    me.send({ t: 'aim', a: shot.a, p: shot.p });
    me.send({ t: 'shoot', a: shot.a, p: shot.p, sx: 0, sy: 0 });
    await until(() => cap.state.game && cap.state.game.shotNo > before && cap.state.phase !== 'rolling' || cap.msgs.some(m => m.t === 'nope' && !m.seen && (m.seen = true)), 20000, 'shot to finish');
    shots++;
    if (shots > 1500) throw new Error(mode + ' never finished');
  }
  const g = cap.state.game;
  assert(g.over && g.winnerIds && g.winnerIds.length, 'there is a winner');
  assert(tv.msgs.some(m => m.t === 'shot' && m.rec && m.rec.frames.length), 'TV received shot recordings');
  // Rematch then back to lobby.
  cap.send({ t: 'rematch' }); await until(() => cap.state.phase === 'intro', 3000, 'rematch');
  cap.send({ t: 'lobby' }); await until(() => cap.state.phase === 'lobby', 3000, 'lobby');
  for (const c of [tv, ...phones]) c.ws.close();
  // A human can lose before a bot shoots (black too early), so the bots are checked across all bot matches.
  totalBotShots += botShots;
  console.log('party: ' + mode + ' with ' + n + ' players' + (bots.length ? ' + bots ' + bots.join(',') : '') + ', ' + frames.size + ' frame(s), ' + shots + ' shots, winner ' + g.winnerIds.join(','));
}

(async () => {
  await new Promise(r => srv.stdout.on('data', d => { if (/running/.test(String(d))) r(); }));
  try {
    await playMatch('eightball', 2, { table: 'local' });
    await playMatch('eightball', 4, { table: 'random' });
    await playMatch('killer', 5, { table: 'tour', lives: 3 });
    await playMatch('potluck', 3, { table: 'swiss' });
    await playMatch('killer', 2, { table: 'random', frames: 3, lives: 3 });
    await playMatch('eightball', 1, { table: 'random' }, ['pro']);
    await playMatch('potluck', 1, { table: 'peanut' }, ['easy', 'pub']);
    await playMatch('killer', 2, { table: 'cross', lives: 3 }, ['pub']);
    assert(totalBotShots > 0, 'the bots played');
    await playMatch('nineball', 2, { table: 'bumper' });
    await playMatch('cutthroat', 3, { table: 'random' });
    await playMatch('trickshot', 1, { table: 'random' }, ['pro']);
    await playMatch('speed', 2, { table: 'heart' });
    await playMatch('nineball', 1, { table: 'racetrack' }, ['pub']);
    // Bot seats: only the captain adds them, at most three, and they are never the captain.
    {
      const tv = client(); await tv.ready; tv.send({ t: 'host' }); await until(() => tv.code, 2000, 'room');
      const a = client(), b = client(); await a.ready; await b.ready;
      a.send({ t: 'join', code: tv.code, name: 'A' }); await until(() => a.id, 2000, 'a');
      b.send({ t: 'join', code: tv.code, name: 'B' }); await until(() => b.id, 2000, 'b');
      b.send({ t: 'addBot', skill: 'pro' }); await sleep(100);
      assert.strictEqual(a.state.players.filter(p => p.bot).length, 0, 'only the captain adds bots');
      for (let i = 0; i < 5; i++) a.send({ t: 'addBot', skill: 'weird' });
      await until(() => a.state.players.filter(p => p.bot).length === 3, 2000, 'three bots');
      await sleep(100);
      assert.strictEqual(a.state.players.filter(p => p.bot).length, 3, 'never more than three bots');
      assert(a.state.players.filter(p => p.bot).every(p => p.bot === 'pub'), 'unknown skill falls back to pub');
      const bot = a.state.players.find(p => p.bot);
      a.send({ t: 'botSkill', id: bot.id, skill: 'easy' }); a.send({ t: 'removeBot', id: a.state.players.filter(p => p.bot)[1].id });
      await until(() => a.state.players.filter(p => p.bot).length === 2 && a.state.players.find(p => p.id === bot.id).bot === 'easy', 2000, 'bot edit');
      a.send({ t: 'leave' }); await until(() => b.state.captainId === b.id, 2000, 'captain passes to a human, not a bot');
      for (const c of [tv, a, b]) c.ws.close();
      console.log('party: bot seats OK');
    }
    // Security: someone who is not the shooter cannot shoot; bad input is ignored.
    const tv = client(); await tv.ready; tv.send({ t: 'host' }); await until(() => tv.code, 2000, 'room');
    const a = client(), b = client(); await a.ready; await b.ready;
    a.send({ t: 'join', code: tv.code, name: 'A' }); await until(() => a.id, 2000, 'a');
    b.send({ t: 'join', code: tv.code, name: 'B' }); await until(() => b.id, 2000, 'b');
    a.send({ t: 'start' }); await until(() => a.state.phase === 'aim', 5000, 'aim');
    const other = a.state.game.shooter === a.id ? b : a;
    other.send({ t: 'shoot', a: 0, p: 1 }); other.send({ t: 'shoot', a: 'x', p: 'y' }); other.send({ t: 'config', config: { mode: 'killer' } });
    await sleep(150);
    assert.strictEqual(a.state.game.shotNo, 0, 'only the shooter can shoot');
    b.send({ t: 'join', code: 'ZZZZ', name: 'x' });
    await until(() => b.msgs.some(m => m.t === 'joinError'), 2000, 'bad code error');
    console.log('party: OK');
  } catch (e) { console.error(e); process.exitCode = 1; }
  srv.kill('SIGTERM');
})();
