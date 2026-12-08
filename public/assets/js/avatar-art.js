/*
 * BAULK avatar portraits. Uses the real portraits (JPG) when they exist in /assets/img/avatars/,
 * otherwise paints a stand-in character from the cast's colours so every player still has a face.
 */
(function () {
  'use strict';
  const cache = new Map();

  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const f = v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
    return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
  }

  /** Paint a stand-in portrait (2:3) onto a canvas and return it. */
  function standIn(av, w) {
    const h = Math.round(w * 1.5);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    const L = av.look || { skin: '#E0B090', hair: '#333', shirt: '#2F9BFF', style: 'side' };
    const s = w / 100;
    // Backdrop: pool-hall glow.
    const bg = x.createRadialGradient(50 * s, 55 * s, 5 * s, 50 * s, 70 * s, 90 * s);
    bg.addColorStop(0, shade(L.shirt, 0.25)); bg.addColorStop(0.55, shade(L.shirt, -0.55)); bg.addColorStop(1, '#07090a');
    x.fillStyle = bg; x.fillRect(0, 0, w, h);
    // Cue over the shoulder.
    x.save(); x.translate(78 * s, 150 * s); x.rotate(-0.42);
    const cg = x.createLinearGradient(-2 * s, 0, 2 * s, 0); cg.addColorStop(0, '#7a4a1e'); cg.addColorStop(0.5, '#e8c890'); cg.addColorStop(1, '#7a4a1e');
    x.fillStyle = cg; x.fillRect(-1.6 * s, -150 * s, 3.2 * s, 150 * s);
    x.fillStyle = '#f4f1ea'; x.fillRect(-1.3 * s, -152 * s, 2.6 * s, 4 * s);
    x.fillStyle = '#2a6fd6'; x.fillRect(-1.3 * s, -154 * s, 2.6 * s, 2 * s);
    x.fillStyle = '#1a1208'; x.fillRect(-2.2 * s, -45 * s, 4.4 * s, 45 * s);
    x.restore();
    // Body.
    x.fillStyle = L.shirt;
    x.beginPath(); x.moveTo(8 * s, 150 * s); x.quadraticCurveTo(10 * s, 98 * s, 50 * s, 94 * s); x.quadraticCurveTo(90 * s, 98 * s, 92 * s, 150 * s); x.fill();
    const sh = x.createLinearGradient(0, 95 * s, 0, 150 * s); sh.addColorStop(0, 'rgba(255,255,255,0.18)'); sh.addColorStop(1, 'rgba(0,0,0,0.45)');
    x.fillStyle = sh; x.fill();
    // Collar.
    x.fillStyle = shade(L.shirt, 0.4);
    x.beginPath(); x.moveTo(38 * s, 95 * s); x.lineTo(50 * s, 110 * s); x.lineTo(62 * s, 95 * s); x.lineTo(56 * s, 93 * s); x.lineTo(50 * s, 101 * s); x.lineTo(44 * s, 93 * s); x.fill();
    // Neck and head.
    x.fillStyle = shade(L.skin, -0.18); x.fillRect(42 * s, 78 * s, 16 * s, 20 * s);
    const hg = x.createRadialGradient(44 * s, 52 * s, 4 * s, 50 * s, 60 * s, 30 * s);
    hg.addColorStop(0, shade(L.skin, 0.18)); hg.addColorStop(1, shade(L.skin, -0.2));
    x.fillStyle = hg;
    x.beginPath(); x.ellipse(50 * s, 60 * s, 23 * s, 27 * s, 0, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.ellipse(27 * s, 62 * s, 4 * s, 6 * s, 0, 0, Math.PI * 2); x.ellipse(73 * s, 62 * s, 4 * s, 6 * s, 0, 0, Math.PI * 2); x.fill();
    // Hair by style.
    x.fillStyle = L.hair;
    const st = L.style;
    x.beginPath();
    if (st === 'bald') { x.ellipse(28 * s, 55 * s, 5 * s, 9 * s, 0.2, 0, Math.PI * 2); x.ellipse(72 * s, 55 * s, 5 * s, 9 * s, -0.2, 0, Math.PI * 2); }
    else if (st === 'long') { x.ellipse(50 * s, 48 * s, 27 * s, 22 * s, 0, Math.PI, 0); x.rect(23 * s, 48 * s, 9 * s, 50 * s); x.rect(68 * s, 48 * s, 9 * s, 50 * s); }
    else if (st === 'bun') { x.ellipse(50 * s, 44 * s, 25 * s, 15 * s, 0, Math.PI, 0); x.ellipse(50 * s, 26 * s, 11 * s, 9 * s, 0, 0, Math.PI * 2); }
    else if (st === 'afro') { x.ellipse(50 * s, 42 * s, 34 * s, 26 * s, 0, 0, Math.PI * 2); }
    else if (st === 'spiky') { for (let i = 0; i < 7; i++) { x.moveTo((27 + i * 7.5) * s, 44 * s); x.lineTo((31 + i * 7.5) * s, 24 * s); x.lineTo((35 + i * 7.5) * s, 44 * s); } x.ellipse(50 * s, 44 * s, 24 * s, 10 * s, 0, Math.PI, 0); }
    else if (st === 'quiff') { x.ellipse(50 * s, 42 * s, 24 * s, 12 * s, 0, Math.PI, 0); x.ellipse(56 * s, 30 * s, 16 * s, 9 * s, -0.3, 0, Math.PI * 2); }
    else if (st === 'mop') { x.ellipse(50 * s, 44 * s, 28 * s, 20 * s, 0, Math.PI, 0); x.rect(22 * s, 42 * s, 56 * s, 9 * s); }
    else if (st === 'bob') { x.ellipse(50 * s, 50 * s, 28 * s, 26 * s, 0, Math.PI, 0); x.rect(22 * s, 48 * s, 10 * s, 26 * s); x.rect(68 * s, 48 * s, 10 * s, 26 * s); }
    else if (st === 'cap') { x.ellipse(50 * s, 42 * s, 25 * s, 14 * s, 0, Math.PI, 0); }
    else if (st === 'updo') { x.ellipse(50 * s, 42 * s, 25 * s, 16 * s, 0, Math.PI, 0); x.ellipse(50 * s, 24 * s, 16 * s, 11 * s, 0, 0, Math.PI * 2); }
    else if (st === 'beard') { x.ellipse(50 * s, 42 * s, 24 * s, 11 * s, 0, Math.PI, 0); x.moveTo(28 * s, 64 * s); x.quadraticCurveTo(50 * s, 108 * s, 72 * s, 64 * s); x.quadraticCurveTo(50 * s, 80 * s, 28 * s, 64 * s); }
    else { x.ellipse(50 * s, 43 * s, 25 * s, 14 * s, 0, Math.PI, 0); x.ellipse(36 * s, 40 * s, 14 * s, 8 * s, 0.4, 0, Math.PI * 2); }
    x.fill();
    if (st === 'cap') {
      x.fillStyle = shade(L.shirt, -0.2);
      x.beginPath(); x.ellipse(50 * s, 40 * s, 25 * s, 13 * s, 0, Math.PI, 0); x.fill();
      x.fillRect(50 * s, 38 * s, 30 * s, 4 * s);
    }
    if (st === 'updo' || st === 'the_duchess') {
      x.fillStyle = '#f4efe6';
      for (let i = 0; i < 9; i++) { x.beginPath(); x.arc((34 + i * 4) * s, (96 + Math.sin(i / 8 * Math.PI) * 6) * s, 1.8 * s, 0, Math.PI * 2); x.fill(); }
    }
    // Face.
    x.fillStyle = '#fff';
    x.beginPath(); x.ellipse(41 * s, 58 * s, 4.5 * s, 3.4 * s, 0, 0, Math.PI * 2); x.ellipse(59 * s, 58 * s, 4.5 * s, 3.4 * s, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#1b130e';
    x.beginPath(); x.arc(42 * s, 58.5 * s, 2 * s, 0, Math.PI * 2); x.arc(60 * s, 58.5 * s, 2 * s, 0, Math.PI * 2); x.fill();
    x.strokeStyle = st === 'bald' ? '#c9b89d' : L.hair; x.lineWidth = 2.2 * s; x.lineCap = 'round';
    x.beginPath(); x.moveTo(36 * s, 51 * s); x.lineTo(46 * s, 50 * s); x.moveTo(54 * s, 50 * s); x.lineTo(64 * s, 51 * s); x.stroke();
    x.strokeStyle = shade(L.skin, -0.35); x.lineWidth = 1.6 * s;
    x.beginPath(); x.moveTo(50 * s, 60 * s); x.quadraticCurveTo(47 * s, 68 * s, 51 * s, 69 * s); x.stroke();
    x.fillStyle = '#6b1d1d';
    x.beginPath(); x.moveTo(40 * s, 75 * s); x.quadraticCurveTo(50 * s, 86 * s, 60 * s, 75 * s); x.quadraticCurveTo(50 * s, 79 * s, 40 * s, 75 * s); x.fill();
    x.fillStyle = '#fff'; x.fillRect(44 * s, 75.5 * s, 12 * s, 2 * s);
    // Cheeks.
    x.fillStyle = 'rgba(220,80,80,0.18)';
    x.beginPath(); x.arc(35 * s, 68 * s, 5 * s, 0, Math.PI * 2); x.arc(65 * s, 68 * s, 5 * s, 0, Math.PI * 2); x.fill();
    return c;
  }

  /**
   * Returns a promise of an image-like source. Small slots get the head-and-shoulders crop,
   * big ones (full = true) the whole character. Missing files fall back to the stand-in.
   */
  function load(url) {
    return new Promise(resolve => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = url; });
  }
  function portrait(av, full) {
    if (!av) return Promise.resolve(null);
    const key = av.id + (full ? ':full' : ':face');
    if (cache.has(key)) return cache.get(key);
    const base = '/assets/img/avatars/';
    const first = full || !av.face ? av.file : av.face, second = full || !av.face ? null : av.file;
    const p = load(base + first)
      .then(img => img || (second ? load(base + second) : null))
      .then(img => img || standIn(av, 200));
    cache.set(key, p);
    return p;
  }
  /** Fill an <img> element with the portrait. */
  const urls = new Map();
  function fill(imgEl, av, full) {
    if (!av) return;
    const key = av.id + (full ? ':full' : ':face');
    if (urls.has(key)) { imgEl.src = urls.get(key); return; }
    portrait(av, full).then(src => {
      if (!src) return;
      const u = src instanceof HTMLCanvasElement ? src.toDataURL() : src.src;
      urls.set(key, u); imgEl.src = u;
    });
  }

  window.BaulkAvatars = { portrait, fill, standIn };
}());
