'use strict';
// Optional: download Creative Claw media listed in deployment/media.json into public/assets.
// media.json format: { "public/assets/sfx/ball_click_1.mp3": "https://cdn.creativeclaw.co/...", ... }
// Missing or failed files are skipped: the game always has built-in fallbacks.
const fs = require('fs');
const path = require('path');
const https = require('https');
const list = path.join(__dirname, 'media.json');
if (!fs.existsSync(list)) { console.log('fetch-media: no deployment/media.json yet, using built-in sounds and portraits'); process.exit(0); }
const map = JSON.parse(fs.readFileSync(list, 'utf8'));
const root = path.join(__dirname, '..');
const get = (url, file) => new Promise(resolve => {
  https.get(url, res => {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) return get(res.headers.location, file).then(resolve);
    if (res.statusCode !== 200) { console.log('skip', file, res.statusCode); res.resume(); return resolve(); }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    res.pipe(fs.createWriteStream(file)).on('finish', resolve);
  }).on('error', e => { console.log('skip', file, e.message); resolve(); });
});
(async () => {
  for (const [rel, url] of Object.entries(map)) {
    const file = path.normalize(path.join(root, rel));
    if (!file.startsWith(path.join(root, 'public', 'assets') + path.sep)) { console.log('refusing', rel); continue; }
    await get(url, file); console.log('ok', rel);
  }
})();
