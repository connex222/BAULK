'use strict';
/*
 * BAULK server: TV + phone party pool.
 *  - Serves the TV page (/tv), the phone cue (/phone) and /assets.
 *  - Runs rooms over WebSockets. The server is the referee: phones send aim, power and spin,
 *    the server plays the shot with real physics and sends the TV a recording to animate.
 *
 * Run locally:  npm install  then  npm start  then open http://localhost:3000
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { BY_ID: TABLES, TABLES: TABLE_LIST, canPlace, inBaulk, R } = require('./lib/tables');
const { simulate, powerToSpeed } = require('./lib/physics');
const Rules = require('./lib/rules');
const { AVATARS, BY_ID: AVATAR, freeAvatars } = require('./lib/avatars');
const { clientIp, isLocalAddress, makeBudget, safeSend } = require('./lib/abuse');
const Bot = require('./lib/bot');

const LIMITS = {
  MAX_ROOMS: 500, MAX_ROOMS_PER_IP: 3, MAX_CONN_PER_IP: 20, BAD_LOOKUPS_PER_MIN: 30,
  MSG_PER_SEC: 60, MSG_BURST: 120, MAX_BUFFERED_BYTES: 2 * 1024 * 1024
};
const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const SPEED = Math.max(1, Number(process.env.BAULK_SPEED) || 1);   // tests run timers faster
const T = { INTRO: 4200, SETTLE: 900, FRAME_END: 6500, LOBBY_DROP: 45000, ROOM_IDLE: 15 * 60 * 1000 };
for (const k of ['INTRO', 'SETTLE', 'FRAME_END']) T[k] = Math.round(T[k] / SPEED);
const MAX_PLAYERS = 8;
const MAX_BOTS = 3;
const COLOURS = ['#E8443A', '#2F9BFF', '#F5C518', '#3CCB7F', '#B266FF', '#FF8A3D', '#2DD4CF', '#FF5FA2'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIFFICULTY = ['easy', 'normal', 'pro'];

/* ------------------------------------------------------------ static files */
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain'
};
const ROUTES = { '/': 'index.html', '/tv': 'tv.html', '/phone': 'phone.html' };
const SHARED = { '/shared/tables.js': path.join(__dirname, 'lib', 'tables.js'), '/shared/playback.js': path.join(__dirname, 'lib', 'playback.js'), '/shared/announcer.js': path.join(__dirname, 'lib', 'announcer.js') };
const CATALOG = JSON.stringify({
  modes: Rules.MODES, options: Rules.OPTIONS,
  tables: TABLE_LIST.map(t => ({ id: t.id, name: t.name, blurb: t.blurb, pockets: t.pocketCount })),
  avatars: AVATARS
});
let shuttingDown = false;

const server = http.createServer((req, res) => {
  try { serveHttp(req, res); } catch { if (!res.headersSent) { res.writeHead(400); res.end(); } else res.destroy(); }
});
function serveHttp(req, res) {
  if (shuttingDown) { res.writeHead(503, { 'Retry-After': '2' }); return res.end('Server restarting'); }
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname); } catch { res.writeHead(400); return res.end(); }
  if (pathname.includes('\0')) { res.writeHead(400); return res.end(); }
  if (pathname === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  if (pathname === '/catalog.json') { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }); return res.end(CATALOG); }
  let file;
  if (SHARED[pathname]) file = SHARED[pathname];
  else {
    const rel = ROUTES[pathname] || pathname.replace(/^\/+/, '');
    file = path.normalize(path.join(PUBLIC, rel));
    if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': st.size,
      'Cache-Control': ext === '.html' || SHARED[pathname] ? 'no-cache' : 'public, max-age=3600'
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}

/* ----------------------------------------------------------------- rooms */
const rooms = new Map();
const roomsByIp = new Map();
const newCode = () => {
  for (let i = 0; i < 60; i++) {
    const c = Array.from({ length: 4 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
    if (!rooms.has(c)) return c;
  }
  return null;
};
const secret = () => crypto.randomBytes(16).toString('hex');
const sameSecret = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
function send(ws, msg) { if (ws && ws.readyState === 1) safeSend(ws, JSON.stringify(msg), LIMITS.MAX_BUFFERED_BYTES); }
function broadcast(room, msg, except) {
  const text = JSON.stringify(msg);
  for (const ws of [room.tv, ...room.players.map(p => p.ws)]) if (ws && ws !== except && ws.readyState === 1) safeSend(ws, text, LIMITS.MAX_BUFFERED_BYTES);
}
const playerById = (room, id) => room.players.find(p => p.id === id);
function later(room, ms, fn) {
  const id = setTimeout(() => { room.timers.delete(id); if (rooms.has(room.code)) fn(); }, ms);
  room.timers.add(id);
}
function clearTimers(room) { for (const id of room.timers) clearTimeout(id); room.timers.clear(); }
const touch = room => { room.lastActive = Date.now(); };

function createRoom(ip) {
  if (rooms.size >= LIMITS.MAX_ROOMS) return null;
  const code = newCode(); if (!code) return null;
  const room = {
    code, hostKey: secret(), tv: null, players: [], captainId: null, phase: 'lobby',
    tourNext: 0, config: Rules.normaliseConfig({}), game: null, aim: null, shot: null, timers: new Set(),
    lastActive: Date.now(), ip, nextId: 1
  };
  rooms.set(code, room);
  return room;
}
function refreshCaptain(room) {
  const cap = playerById(room, room.captainId);
  if (cap && cap.online && !cap.bot) return;
  const next = room.players.find(p => p.online && !p.bot) || room.players.find(p => !p.bot);
  room.captainId = next ? next.id : null;
}

function publicState(room) {
  const g = room.game;
  const s = {
    t: 'state', code: room.code, phase: room.phase, captainId: room.captainId,
    players: room.players.map(p => ({ id: p.id, name: p.name, colour: p.colour, avatarId: p.avatarId, online: p.online, difficulty: p.difficulty, bot: p.bot || null })),
    config: room.config
  };
  if (g) {
    const shooter = Rules.shooterId(g);
    const groupFor = id => g.mode === 'eightball' ? (g.groups[Rules.sideOf(g, id)] || null) : null;
    s.game = {
      mode: g.mode, frameNo: g.frameNo, frames: g.config.frames, tableId: g.tableId, balls: g.balls,
      shooter, ballInHand: g.ballInHand, breakShot: g.breakShot, golden: g.golden, shotNo: g.shotNo,
      order: g.order, teams: g.teams, frameWins: g.frameWins, lives: g.lives, scores: g.scores, out: g.out,
      groups: Object.fromEntries(g.order.map(id => [id, groupFor(id)])),
      lesson: g.lesson || null, target: g.lesson ? g.lesson.text : Rules.target(g), lastShot: g.lastShot, over: g.over, winnerIds: g.winnerIds, frameOver: g.frameOver,
      owned: g.owned, visited: g.visited,
      trick: g.trick && { no: g.trick.no, of: Rules.TRICKS_PER_FRAME, tries: g.trick.tries, text: g.trick.text, kind: g.trick.kind, target: g.trick.target },
      clockLeft: g.mode === 'speed' && room.clock && room.clock.key === speedKey(g) ? Math.max(0, room.clock.until - Date.now()) : null
    };
  }
  return s;
}
function pushState(room) { speedClock(room); broadcast(room, publicState(room)); maybeBotTurn(room); }

/* Speed Pool: a minute per visit, started when the visit's first aim begins. */
const speedKey = g => g.frameNo + ':' + g.visitNo;
function speedClock(room) {
  const g = room.game;
  if (!g || g.mode !== 'speed' || g.frameOver || room.phase !== 'aim') return;
  const key = speedKey(g);
  if (room.clock && room.clock.key === key) return;
  const ms = Math.round(Rules.SPEED_VISIT_MS / SPEED);
  room.clock = { key, until: Date.now() + ms };
  later(room, ms, () => {
    if (room.game !== g || speedKey(g) !== key || g.frameOver) return;
    if (room.phase === 'rolling') { g.timeUp = true; return; }      // the shot in progress still counts
    if (room.phase !== 'aim') return;
    const sum = Rules.endVisit(g, null);
    afterShot(room, g, sum);
  });
}

/* ----------------------------------------------------------------- game */
function startMatch(room, replayTable) {
  const online = room.players.filter(p => p.online);
  room.players = online;
  const mode = Rules.MODES[room.config.mode];
  if (online.length < mode.min || online.length > mode.max) return false;
  clearTimers(room);
  const config = replayTable ? { ...room.config, table: replayTable } : room.config;
  room.game = Rules.newGame(config, online);
  room.game.tourOffset = room.tourNext;
  beginFrame(room);
  return true;
}
function beginFrame(room) {
  Rules.startFrame(room.game);
  if (room.game.config.table === 'tour') room.tourNext = (room.game.tourOffset + room.game.frameNo) % TABLE_LIST.length;
  room.phase = 'intro'; room.aim = null; room.shot = null; room.clock = null;
  pushState(room);
  later(room, T.INTRO, () => { room.phase = 'aim'; pushState(room); });
}

function handleShoot(room, player, m) {
  const g = room.game;
  if (!g || room.phase !== 'aim' || Rules.shooterId(g) !== player.id) return;
  const a = Number(m.a), p = Number(m.p), sx = Number(m.sx) || 0, sy = Number(m.sy) || 0;
  if (!Number.isFinite(a) || !Number.isFinite(p) || p < 0.01) return;
  const table = TABLES[g.tableId];
  const cue = g.balls.find(b => b.id === 0);
  if (!cue) return;
  if (g.ballInHand && !validCue(g, table, [cue.x, cue.y])) {
    send(player.ws, { t: 'nope', why: 'Put the white somewhere legal first.' });
    return;
  }
  // Tell the TV straight away so the cue strikes the moment the player lets go; the physics
  // (up to a few hundred ms on a small server) runs on the next tick, after this is on the wire.
  room.phase = 'rolling'; room.aim = null;
  broadcast(room, { t: 'strike', a, p, by: player.id });
  setImmediate(() => { if (rooms.has(room.code) && room.game === g) runShot(room, player, g, table, a, p, sx, sy); });
}
function runShot(room, player, g, table, a, p, sx, sy) {
  const res = simulate(table, g.balls, {
    dir: [Math.cos(a), Math.sin(a)], speed: powerToSpeed(p),
    side: Math.max(-1, Math.min(1, sx)), top: Math.max(-1, Math.min(1, sy))
  });
  g.shotNo++;
  room.shot = { shotNo: g.shotNo, start: g.balls.map(b => ({ ...b })), rec: { frames: res.frames, keys: res.keys, frameStep: res.frameStep, events: res.events, duration: res.duration }, shooter: player.id, a, p, sx, sy };
  room.aim = null;
  touch(room);
  broadcast(room, { t: 'shot', ...room.shot });
  later(room, Math.round(res.duration * 1000 / SPEED) + T.SETTLE, () => {
    if (g.lesson) {
      const white = res.balls.find(b => b.id === 0), ring = g.lesson.ring;
      const pot = res.potted.some(b => b.id === 1);
      const onMark = white && ring && Math.hypot(white.x - ring.x, white.y - ring.y) <= ring.r;
      const feedback = !white ? 'In-off. Try a softer stroke.' : !pot ? 'Missed the pot. Aim through the centre of the object ball.' :
        !ring ? 'Straight pot made.' : onMark ? 'Pot made and the white landed in the ring.' : 'Pot made. Adjust power to land in the ring.';
      broadcast(room, { t: 'lessonResult', text: feedback });
      if (g.lesson.step === 3) { returnToLobby(room); return; }
      setLessonShot(g, g.lesson.step + 1);
      room.phase = 'aim'; room.shot = null; pushState(room); return;
    }
    const sum = Rules.applyShot(g, res);
    Rules.prepare(g);
    afterShot(room, g, sum);
  });
}
function afterShot(room, g, sum) {
  if (sum.frameOver) {
    room.phase = g.over ? 'matchEnd' : 'frameEnd';
    pushState(room);
    if (!g.over) later(room, T.FRAME_END, () => beginFrame(room));
  } else {
    room.phase = 'aim';
    pushState(room);
  }
}
function validCue(g, table, p) {
  if (!canPlace(table, p, g.balls, 0)) return false;
  if (g.ballInHand === 'baulk' && !inBaulk(table, p)) return false;
  return true;
}

/* ------------------------------------------------------------- messages */
function setLessonShot(g, step) {
  const prompts = ['Centre ball, 30% power. Pot the 1 straight into the middle pocket.',
    'Top spin, about 20% power. Follow the 1 towards the ring.',
    'Backspin, about 30% power. Draw the white back into the ring.'];
  g.balls = [{ id: 0, x: 0, y: 0.04 }, { id: 1, x: 0, y: -0.15 }];
  g.ballInHand = false; g.breakShot = false;
  g.lesson = { step, text: 'Shot ' + step + '/3 · ' + prompts[step - 1],
    ring: step === 1 ? null : { x: 0, y: step === 2 ? -0.44 : 0.18, r: 0.12 } };
}
function returnToLobby(room) {
  clearTimers(room); room.game = null; room.phase = 'lobby'; room.shot = null; room.aim = null;
  room.players = room.players.filter(p => p.online);
  refreshCaptain(room); pushState(room);
}
const HANDLERS = {
  warmup(ws, m, room, player) {
    if (room.phase !== 'lobby' || player.id !== room.captainId) return;
    const g = Rules.newGame(Rules.normaliseConfig({ mode: 'practice', table: 'local' }), [player]);
    Rules.startFrame(g); setLessonShot(g, 1);
    room.game = g; room.phase = 'aim'; room.shot = null; room.aim = null; pushState(room);
  },
  host(ws, m) {
    detach(ws);
    let room = typeof m.code === 'string' ? rooms.get(m.code.toUpperCase()) : null;
    if (room && !sameSecret(m.hostKey, room.hostKey)) room = null;
    if (!room) {
      const owned = roomsByIp.get(ws.ip) || 0;
      if (!ws.local && owned >= LIMITS.MAX_ROOMS_PER_IP) {
        // Recycle this address's oldest empty room instead of refusing a TV.
        for (const r of rooms.values()) if (r.ip === ws.ip && !r.players.some(p => p.online) && (!r.tv || r.tv.readyState !== 1)) { closeRoom(r); break; }
      }
      room = createRoom(ws.ip);
      if (!room) return send(ws, { t: 'error', why: 'The server is full. Try again in a minute.' });
      roomsByIp.set(ws.ip, (roomsByIp.get(ws.ip) || 0) + 1);
    }
    if (room.tv && room.tv !== ws) { try { room.tv.close(4001, 'replaced'); } catch { /* ignore */ } }
    room.tv = ws; ws.room = room; ws.role = 'tv';
    touch(room);
    send(ws, { t: 'hosted', code: room.code, hostKey: room.hostKey });
    send(ws, publicState(room));
    if (room.phase === 'rolling' && room.shot) send(ws, { t: 'shot', ...room.shot, late: true });
  },
  join(ws, m) {
    const code = String(m.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) { badLookup(ws); return send(ws, { t: 'joinError', why: 'No table with code ' + code.slice(0, 4) + '. Check the TV.' }); }
    detach(ws);
    // Rejoin an existing seat.
    let p = typeof m.key === 'string' ? room.players.find(x => sameSecret(x.key, m.key)) : null;
    if (!p) {
      if (room.phase !== 'lobby') return send(ws, { t: 'joinError', why: 'That game has started. Wait for the next one.' });
      if (room.players.length >= MAX_PLAYERS) return send(ws, { t: 'joinError', why: 'The table is full (8 players).' });
      const name = cleanName(m.name) || 'Player ' + (room.players.length + 1);
      const used = new Set(room.players.map(x => x.colour));
      const want = AVATAR[m.avatarId] && !room.players.some(x => x.avatarId === m.avatarId) ? m.avatarId : null;
      const free = freeAvatars(room.players);
      p = {
        id: 'p' + (room.nextId++), key: secret(), name, colour: COLOURS.find(c => !used.has(c)) || COLOURS[0],
        avatarId: want || (free[Math.floor(Math.random() * free.length)] || AVATARS[0]).id,
        difficulty: DIFFICULTY.includes(m.difficulty) ? m.difficulty : 'normal', online: true, ws: null
      };
      room.players.push(p);
    }
    if (p.ws && p.ws !== ws) { try { p.ws.close(4001, 'replaced'); } catch { /* ignore */ } }
    clearTimeout(p.dropTimer);
    p.ws = ws; p.online = true;
    ws.room = room; ws.role = 'phone'; ws.playerId = p.id;
    refreshCaptain(room);
    touch(room);
    send(ws, { t: 'joined', id: p.id, key: p.key, code: room.code });
    pushState(room);
    if (room.phase === 'aim' && room.aim) send(ws, { t: 'aim', ...room.aim });
  },
  leave(ws, m, room, player) {
    room.players = room.players.filter(p => p !== player);
    if (room.game) {
      // Leaving mid-game: treat as out so the turn moves on.
      const g = room.game;
      if (g.order.includes(player.id)) {
        const wasShooter = Rules.shooterId(g) === player.id;
        g.out[player.id] = true;
        if (wasShooter && room.phase === 'aim') skipTurn(g);
      }
    }
    ws.room = null; ws.role = null; ws.playerId = null;
    refreshCaptain(room);
    pushState(room);
  },
  config(ws, m, room, player) {
    if (player.id !== room.captainId || room.phase !== 'lobby') return;
    room.config = Rules.normaliseConfig({ ...room.config, ...m.config });
    pushState(room);
  },
  avatar(ws, m, room, player) {
    if (room.phase !== 'lobby' || !AVATAR[m.id]) return;
    if (room.players.some(p => p !== player && p.avatarId === m.id)) return;
    player.avatarId = m.id; pushState(room);
  },
  profile(ws, m, room, player) {
    const n = cleanName(m.name); if (n) player.name = n;
    if (DIFFICULTY.includes(m.difficulty)) player.difficulty = m.difficulty;
    pushState(room);
  },
  start(ws, m, room, player) {
    if (player.id !== room.captainId || room.phase !== 'lobby') return;
    if (!startMatch(room)) { const md = Rules.MODES[room.config.mode]; send(ws, { t: 'nope', why: md.name + ' is for ' + md.min + (md.max < 8 ? ' to ' + md.max : ' or more') + ' players.' }); }
  },
  rematch(ws, m, room, player) {
    if (player.id !== room.captainId || room.phase !== 'matchEnd') return;
    startMatch(room, m.sameTable === true ? room.game.tableId : null);
  },
  lobby(ws, m, room, player) {
    if (player.id !== room.captainId) return;
    returnToLobby(room);
  },
  skip(ws, m, room, player) {
    if (player.id !== room.captainId || room.phase !== 'aim' || !room.game) return;
    const g = room.game;
    if (g.lesson) return;
    skipTurn(g);
    if (!g.ballInHand) g.ballInHand = 'anywhere';
    room.aim = null; pushState(room);
  },
  rerack(ws, m, room, player) {
    if (player.id !== room.captainId || room.phase !== 'aim' || !room.game || room.game.mode !== 'practice' || room.game.lesson) return;
    const g = room.game;
    g.balls = Rules.rack(TABLES[g.tableId], g.mode); g.breakShot = true; g.ballInHand = 'baulk';
    pushState(room);
  },
  aim(ws, m, room, player) {
    const g = room.game;
    if (!g || room.phase !== 'aim' || Rules.shooterId(g) !== player.id) return;
    const a = Number(m.a), p = Number(m.p);
    if (!Number.isFinite(a)) return;
    room.aim = { a, p: Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 0, sx: clamp(m.sx), sy: clamp(m.sy), by: player.id };
    broadcast(room, { t: 'aim', ...room.aim }, ws);
  },
  place(ws, m, room, player) {
    const g = room.game;
    if (!g || room.phase !== 'aim' || Rules.shooterId(g) !== player.id || !g.ballInHand) return;
    const x = Number(m.x), y = Number(m.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const table = TABLES[g.tableId];
    const ok = validCue(g, table, [x, y]);
    if (ok) { const cue = g.balls.find(b => b.id === 0); cue.x = +x.toFixed(5); cue.y = +y.toFixed(5); }
    broadcast(room, { t: 'place', x, y, ok, final: !!m.final });
    if (m.final) pushState(room);
  },
  shoot(ws, m, room, player) { handleShoot(room, player, m); },
  addBot(ws, m, room, player) {
    if (player.id !== room.captainId || room.phase !== 'lobby') return;
    if (room.players.length >= MAX_PLAYERS) return send(ws, { t: 'nope', why: 'The table is full (8 players).' });
    if (room.players.filter(p => p.bot).length >= MAX_BOTS) return send(ws, { t: 'nope', why: 'Three computer players is the limit.' });
    const skill = Bot.SKILL_IDS.includes(m.skill) ? m.skill : 'pub';
    const used = new Set(room.players.map(x => x.colour));
    const free = freeAvatars(room.players);
    const av = free[Math.floor(Math.random() * free.length)] || AVATARS[0];
    room.players.push({
      id: 'p' + (room.nextId++), key: null, name: av.nickname.slice(0, 14), colour: COLOURS.find(c => !used.has(c)) || COLOURS[0],
      avatarId: av.id, difficulty: 'normal', online: true, ws: null, bot: skill
    });
    touch(room); pushState(room);
  },
  botSkill(ws, m, room, player) {
    if (player.id !== room.captainId || room.phase !== 'lobby') return;
    const b = playerById(room, m.id);
    if (!b || !b.bot || !Bot.SKILL_IDS.includes(m.skill)) return;
    b.bot = m.skill; pushState(room);
  },
  removeBot(ws, m, room, player) {
    if (player.id !== room.captainId || room.phase !== 'lobby') return;
    const b = playerById(room, m.id);
    if (!b || !b.bot) return;
    room.players = room.players.filter(p => p !== b); pushState(room);
  }
};

/* ------------------------------------------------------------ bot turns */
// What the bot is answering: if any of this changes (a skip, a re-rack, a new frame) the plan is stale.
const turnKey = room => { const g = room.game; return g ? [g.frameNo, g.shotNo, Rules.shooterId(g), g.balls.length, g.breakShot, g.ballInHand].join('|') : ''; };
function maybeBotTurn(room) {
  const g = room.game;
  if (!g || room.phase !== 'aim' || g.frameOver) return;
  const bot = playerById(room, Rules.shooterId(g));
  if (!bot || !bot.bot) return;
  // Nobody watching or playing: the bots wait rather than play on for ever.
  if (!room.players.some(p => p.online && !p.bot)) return;
  const key = turnKey(room);
  if (room.botKey === key) return;
  room.botKey = key;
  const live = () => rooms.has(room.code) && room.game === g && room.phase === 'aim' && turnKey(room) === key;
  const pace = ms => Math.round(ms / SPEED);
  later(room, pace(400 + Math.random() * 400), async () => {
    if (!live()) return;
    let plan;
    try { plan = await Bot.decide(g, bot.bot); } catch (e) { console.error('bot', e); plan = null; }
    if (!live()) return;
    if (!plan) { const c = g.balls.find(b => b.id === 0), o = g.balls.find(b => b.id !== 0); plan = { place: null, a: Math.atan2(o.y - c.y, o.x - c.x), p: 0.5, sx: 0, sy: 0 }; }
    let t = 0;
    const step = (ms, fn) => { t += pace(ms); later(room, t, () => { if (live()) fn(); }); };
    if (plan.place) {
      const cue = g.balls.find(b => b.id === 0);
      const from = [cue.x, cue.y];
      for (let i = 1; i <= 6; i++) {
        const k = i / 6, x = from[0] + (plan.place[0] - from[0]) * k, y = from[1] + (plan.place[1] - from[1]) * k;
        step(70, () => broadcast(room, { t: 'place', x, y, ok: i === 6, final: false }));
      }
      step(120, () => {
        const table = TABLES[g.tableId];
        if (validCue(g, table, plan.place)) { cue.x = +plan.place[0].toFixed(5); cue.y = +plan.place[1].toFixed(5); }
        broadcast(room, { t: 'place', x: cue.x, y: cue.y, ok: true, final: true });
      });
    }
    // Sweep the cue round to the line, settle, then pull back and strike.
    const a0 = room.aim && room.aim.by === bot.id ? room.aim.a : plan.a + (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.6);
    let da = plan.a - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    const sweep = 8;
    for (let i = 1; i <= sweep; i++) {
      const e = 1 - Math.pow(1 - i / sweep, 3);
      step(60, () => { room.aim = { a: a0 + da * e, p: 0, sx: plan.sx, sy: plan.sy, by: bot.id }; broadcast(room, { t: 'aim', ...room.aim }); });
    }
    step(250, () => {});
    for (let i = 1; i <= 6; i++) step(45, () => { room.aim = { a: plan.a, p: plan.p * i / 6, sx: plan.sx, sy: plan.sy, by: bot.id }; broadcast(room, { t: 'aim', ...room.aim }); });
    step(150, () => handleShoot(room, bot, { a: plan.a, p: plan.p, sx: plan.sx, sy: plan.sy }));
  });
}
function skipTurn(g) {
  if (g.teams) return Rules.nextTurn(g);
  const n = g.order.length;
  for (let k = 1; k <= n; k++) {
    const i = (g.turn + k) % n;
    if (!g.out[g.order[i]]) { g.turn = i; return; }
  }
}
const clamp = v => Math.max(-1, Math.min(1, Number(v) || 0));
function cleanName(s) { return String(s || '').replace(/[^\p{L}\p{N} '\-_.!]/gu, '').trim().slice(0, 14); }

/* -------------------------------------------------------------- sockets */
const badLookups = makeBudget(LIMITS.BAD_LOOKUPS_PER_MIN);
function badLookup(ws) { if (!ws.local && !badLookups(ws.ip)) { try { ws.close(4009, 'slow down'); } catch { /* ignore */ } } }
function detach(ws) {
  const room = ws.room;
  if (room) {
    if (ws.role === 'tv' && room.tv === ws) room.tv = null;
    if (ws.role === 'phone') {
      const p = playerById(room, ws.playerId);
      if (p && p.ws === ws) { p.ws = null; p.online = false; if (room.phase === 'lobby') room.players = room.players.filter(x => x !== p); refreshCaptain(room); pushState(room); }
    }
  }
  ws.room = null; ws.role = null; ws.playerId = null;
}
function sameSiteOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const u = new URL(origin);
    const allow = String(process.env.BAULK_ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    return u.host === req.headers.host || u.host === req.headers['x-forwarded-host'] || allow.includes(u.origin);
  } catch { return false; }
}
const connCount = new Map();
const wss = new WebSocketServer({
  server, maxPayload: 8 * 1024, verifyClient: ({ req }) => {
    if (!sameSiteOrigin(req)) return false;
    const ip = clientIp(req);
    return isLocalAddress(ip) || (connCount.get(ip) || 0) < LIMITS.MAX_CONN_PER_IP;
  }
});
wss.on('connection', (ws, req) => {
  if (shuttingDown) { ws.close(1012, 'Server restarting'); return; }
  ws.ip = clientIp(req); ws.local = isLocalAddress(ws.ip);
  if (!ws.local) {
    connCount.set(ws.ip, (connCount.get(ws.ip) || 0) + 1);
    ws.once('close', () => { const n = (connCount.get(ws.ip) || 1) - 1; if (n <= 0) connCount.delete(ws.ip); else connCount.set(ws.ip, n); });
  }
  let tokens = LIMITS.MSG_BURST, refilled = Date.now();
  const allow = () => {
    const now = Date.now();
    tokens = Math.min(LIMITS.MSG_BURST, tokens + (now - refilled) * LIMITS.MSG_PER_SEC / 1000); refilled = now;
    if (tokens >= 1) { tokens -= 1; return true; }
    return false;
  };
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', raw => {
    if (shuttingDown || !allow()) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string' || !Object.hasOwn(HANDLERS, m.t)) return;
    const fn = HANDLERS[m.t];
    try {
      if (m.t === 'host' || m.t === 'join') return fn(ws, m);
      if (m.t === 'tvLobby') return;
      const room = ws.room;
      if (!room || ws.role !== 'phone') return;
      const player = playerById(room, ws.playerId);
      if (!player || player.ws !== ws) return;
      fn(ws, m, room, player);
    } catch (e) { console.error('Handler error', m.t, e); }
  });
  ws.on('close', () => {
    const room = ws.room; if (!room) return;
    if (ws.role === 'tv' && room.tv === ws) { room.tv = null; return; }
    if (ws.role === 'phone') {
      const p = playerById(room, ws.playerId);
      if (!p || p.ws !== ws) return;
      p.ws = null; p.online = false;
      if (room.phase === 'lobby') {
        p.dropTimer = setTimeout(() => {
          if (p.online || room.phase !== 'lobby') return;
          room.players = room.players.filter(x => x !== p); refreshCaptain(room); pushState(room);
        }, T.LOBBY_DROP);
      }
      refreshCaptain(room); pushState(room);
    }
  });
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; try { ws.ping(); } catch { /* ignore */ } }
}, 25000);
function closeRoom(room) {
  clearTimers(room); rooms.delete(room.code);
  roomsByIp.set(room.ip, Math.max(0, (roomsByIp.get(room.ip) || 1) - 1));
  if (room.tv) { try { room.tv.close(4002, 'room closed'); } catch { /* ignore */ } }
}
const prune = setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    const humans = room.players.some(p => p.online && !p.bot);
    const anyone = (room.tv && room.tv.readyState === 1) || humans;
    if ((!anyone && now - room.lastActive > T.ROOM_IDLE) || (!humans && now - room.lastActive > T.ROOM_IDLE * 2)) closeRoom(room);
  }
  badLookups.sweep(now);
}, 60000);

server.listen(PORT, () => console.log('BAULK running on port ' + PORT));

function shutdown(sig) {
  if (shuttingDown) return; shuttingDown = true;
  console.log('BAULK: closing on ' + sig);
  clearInterval(heartbeat); clearInterval(prune);
  for (const room of rooms.values()) clearTimers(room);
  setTimeout(() => process.exit(0), 3000).unref();
  for (const ws of wss.clients) { send(ws, { t: 'serverRestarting' }); try { ws.close(1012, 'Server restarting'); } catch { ws.terminate(); } }
  wss.close(); server.close(() => process.exit(0));
}
process.on('uncaughtException', e => console.error('BAULK: uncaught exception', e));
process.on('unhandledRejection', e => console.error('BAULK: unhandled rejection', e));
process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));

module.exports = { server, R };
