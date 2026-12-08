'use strict';
// The announcer's line list, its call-out matching and the Creative Claw prompt stay in step.
const assert = require('assert'), fs = require('fs'), path = require('path');
const { LINES, forCallout } = require('../lib/announcer');
const { AVATARS } = require('../lib/avatars');
const { TABLES } = require('../lib/tables');

const keys = LINES.map(l => l.key);
assert.strictEqual(new Set(keys).size, keys.length, 'announcer keys are unique');
for (const k of keys) assert.match(k, /^[a-z0-9_]+$/, 'file-safe key ' + k);
for (const t of TABLES) assert(keys.includes('table_' + t.id), 'table line ' + t.id);
for (const a of AVATARS) for (const p of ['break_', 'play_', 'frame_', 'wins_']) assert(keys.includes(p + a.id), p + a.id);

// Every call-out the rules can show maps to a recorded line, apart from the deliberately quiet ones.
const QUIET = new Set(['SAFE', 'NO POT', 'MISSED']);
const texts = ['ON SOLIDS', 'ON STRIPES', 'KILLED!', 'FOUL: LIFE LOST', 'LIFE LOST'];
const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'rules.js'), 'utf8');
for (const m of src.matchAll(/text: '([^']{3,})'|text: "([^"]{3,})"/g)) texts.push(m[1] || m[2]);
for (const t of texts) {
  if (QUIET.has(t) || t === 'ON ') continue;
  const k = forCallout(t);
  assert(k && keys.includes(k), 'call-out has a line: ' + t);
}
assert.strictEqual(forCallout('FOUL: LIFE LOST'), 'life_lost');
assert.strictEqual(forCallout('SAFE'), null);

// The prompt file lists every file the game asks for.
const prompt = fs.readFileSync(path.join(__dirname, '..', 'ANNOUNCER_PROMPT.txt'), 'utf8');
for (const k of keys) assert(prompt.includes('vo_' + k + '.mp3'), 'prompt lists vo_' + k + '.mp3 (run node tools/announcer-prompt.js)');
// Lines without a recording yet are simply silent in the game: list them so they get recorded.
const voDir = path.join(__dirname, '..', 'public', 'assets', 'vo');
if (fs.existsSync(voDir)) {
  const missing = keys.filter(k => !fs.existsSync(path.join(voDir, 'vo_' + k + '.mp3')));
  if (missing.length) console.log('announcer: ' + missing.length + ' lines not recorded yet: ' + missing.map(k => 'vo_' + k).join(', '));
}
console.log('announcer: OK,', keys.length, 'lines');
