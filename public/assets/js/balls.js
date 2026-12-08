/*
 * BAULK ball renderer. Each ball is ray-traced per pixel as a real sphere: the numbered spot and
 * stripe are mapped onto the surface and turn as the ball rolls, lit by the lamp above the table,
 * with a glossy highlight, cloth reflection at the rim and soft edges.
 */
(function () {
  'use strict';
  const COLOURS = {
    1: [245, 190, 20], 2: [22, 66, 178], 3: [206, 30, 38], 4: [92, 40, 132], 5: [240, 104, 26],
    6: [12, 118, 60], 7: [120, 28, 30], 8: [14, 14, 16]
  };
  const IVORY = [246, 242, 230], WHITE = [250, 248, 240], SPOT_RED = [196, 34, 40];
  const CIRCLE = Math.cos(0.43), CIRCLE_SIN = Math.sin(0.43);
  const glyphs = {};

  function glyph(n) {
    if (glyphs[n]) return glyphs[n];
    const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d');
    x.fillStyle = '#fbfaf4'; x.fillRect(0, 0, S, S);
    x.fillStyle = '#111';
    x.font = 'bold ' + (n >= 10 ? 34 : 40) + 'px "Oswald", "Arial Narrow", Arial, sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(String(n), S / 2, S / 2 + 2);
    if (n === 6 || n === 9) { x.fillRect(S / 2 - 9, S / 2 + 19, 18, 3); }
    const d = x.getImageData(0, 0, S, S).data;
    glyphs[n] = { S, d };
    return glyphs[n];
  }

  // Surface colour at body coordinates (unit vector).
  function surface(id, bx, by, bz, out) {
    if (id === 0) {
      // Cue ball with six small red spots, so you can see it spin.
      const ax = Math.abs(bx), ay = Math.abs(by), az = Math.abs(bz);
      const m = Math.max(ax, ay, az);
      if (m > 0.985) { out[0] = SPOT_RED[0]; out[1] = SPOT_RED[1]; out[2] = SPOT_RED[2]; return; }
      out[0] = IVORY[0]; out[1] = IVORY[1]; out[2] = IVORY[2]; return;
    }
    const base = COLOURS[id > 8 ? id - 8 : id];
    // Number spots on both sides.
    const ax = bx;
    if (ax > CIRCLE || ax < -CIRCLE) {
      const g = glyph(id);
      const u = (ax > 0 ? by : -by) / CIRCLE_SIN, v = bz / CIRCLE_SIN;
      const rr = u * u + v * v;
      if (rr > 0.86) { out[0] = out[1] = out[2] = 236; return; }
      const px = Math.min(g.S - 1, Math.max(0, ((u * 0.5 + 0.5) * g.S) | 0));
      const py = Math.min(g.S - 1, Math.max(0, ((0.5 - v * 0.5) * g.S) | 0));
      const k = (py * g.S + px) * 4;
      out[0] = g.d[k]; out[1] = g.d[k + 1]; out[2] = g.d[k + 2]; return;
    }
    if (id > 8 && (bz > 0.52 || bz < -0.52)) { out[0] = WHITE[0]; out[1] = WHITE[1]; out[2] = WHITE[2]; return; }
    out[0] = base[0]; out[1] = base[1]; out[2] = base[2];
  }

  // Precomputed sphere normals per pixel radius.
  const discs = new Map();
  function disc(r) {
    const key = Math.round(r * 4) / 4;
    if (discs.has(key)) return discs.get(key);
    const size = Math.ceil(key * 2) + 2, c = size / 2;
    const n = new Float32Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - c) / key, dy = (y + 0.5 - c) / key, d2 = dx * dx + dy * dy, i = (y * size + x) * 4;
      const edge = (1 - Math.sqrt(d2)) * key;               // pixels inside the rim
      const a = Math.max(0, Math.min(1, edge + 0.5));
      if (a <= 0) { n[i + 3] = 0; continue; }
      const dd = Math.min(d2, 0.999);
      n[i] = dx; n[i + 1] = -dy; n[i + 2] = Math.sqrt(1 - dd); n[i + 3] = a;
    }
    const d = { r: key, size, n };
    discs.set(key, d);
    return d;
  }

  /** A ball's orientation (3x3, body to world) and its sprite cache. */
  class Ball {
    constructor(id, rnd) {
      this.id = id;
      rnd = rnd || Math.random;
      // Start with the number roughly facing up, at a random twist.
      const tilt = (rnd() - 0.5) * 1.6, twist = rnd() * Math.PI * 2;
      this.m = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      this.rotate([0, 1, 0], -Math.PI / 2 + tilt * 0.6);
      this.rotate([0, 0, 1], twist);
      this.rotate([1, 0, 0], tilt * 0.4);
      this.canvas = document.createElement('canvas');
      this.ctx = this.canvas.getContext('2d');
      this.dirty = true; this.key = '';
    }
    /** Rotate about a world axis (unit) by angle. */
    rotate(ax, ang) {
      const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c, [x, y, z] = ax;
      const r = [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
      const m = this.m, o = new Array(9);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = r[i * 3] * m[j] + r[i * 3 + 1] * m[3 + j] + r[i * 3 + 2] * m[6 + j];
      this.m = o; this.dirty = true;
    }
    /** Roll by a table displacement (metres, y down the screen). */
    roll(dx, dy, R) {
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1e-7) return;
      this.rotate([dy / d, dx / d, 0], d / R);
      if (++this._n % 200 === 0) this.orthonormalise();
    }
    orthonormalise() {
      const m = this.m;
      let a = [m[0], m[3], m[6]], b = [m[1], m[4], m[7]];
      const na = Math.hypot(...a); a = a.map(v => v / na);
      const k = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; b = b.map((v, i) => v - k * a[i]);
      const nb = Math.hypot(...b); b = b.map(v => v / nb);
      const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      this.m = [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
    }
    /**
     * Render the sprite. r = radius in device pixels. light = world vector toward the lamp.
     * cloth = [r,g,b] for the rim reflection. Returns the canvas (size = disc size).
     */
    render(r, light, cloth, dim) {
      const D = disc(r);
      const key = D.r + '|' + light[0].toFixed(2) + light[1].toFixed(2) + '|' + (dim || 0).toFixed(2);
      if (!this.dirty && key === this.key) return this.canvas;
      this.key = key; this.dirty = false;
      const size = D.size;
      if (this.canvas.width !== size) { this.canvas.width = this.canvas.height = size; this.img = null; }
      if (!this.img) this.img = this.ctx.createImageData(size, size);
      const px = this.img.data, n = D.n, m = this.m;
      const L = norm(light);
      const H = norm([L[0], L[1], L[2] + 1]);
      // A second, softer light from the room.
      const L2 = norm([-0.5, 0.6, 0.8]);
      const col = [0, 0, 0];
      const shade = 1 - (dim || 0);
      for (let i = 0, p = 0; i < n.length; i += 4, p += 4) {
        const a = n[i + 3];
        if (a <= 0) { px[p + 3] = 0; continue; }
        const nx = n[i], ny = n[i + 1], nz = n[i + 2];
        // World normal to body coords: transpose of m.
        const bx = m[0] * nx + m[3] * ny + m[6] * nz;
        const by = m[1] * nx + m[4] * ny + m[7] * nz;
        const bz = m[2] * nx + m[5] * ny + m[8] * nz;
        surface(this.id, bx, by, bz, col);
        const ndl = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
        const ndl2 = Math.max(0, nx * L2[0] + ny * L2[1] + nz * L2[2]);
        const diff = 0.28 + 0.72 * ndl + 0.12 * ndl2;
        const ndh = Math.max(0, nx * H[0] + ny * H[1] + nz * H[2]);
        const spec = Math.pow(ndh, 90) * 1.15 + Math.pow(ndh, 14) * 0.12;
        const fres = Math.pow(1 - nz, 3);                  // rim picks up the cloth colour
        const occl = 0.82 + 0.18 * nz;                      // edges fall off towards the cloth
        for (let c = 0; c < 3; c++) {
          let v = col[c] * diff * occl;
          v = v * (1 - fres * 0.45) + cloth[c] * fres * 0.45;
          v = (v + 255 * spec) * shade;
          px[p + c] = v > 255 ? 255 : v;
        }
        px[p + 3] = a * 255;
      }
      this.ctx.putImageData(this.img, 0, 0);
      return this.canvas;
    }
  }
  Ball.prototype._n = 0;
  function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

  /** Flat colour for UI chips. */
  function css(id) {
    if (id === 0) return '#f4f0e4';
    const c = COLOURS[id > 8 ? id - 8 : id];
    return 'rgb(' + c.join(',') + ')';
  }

  window.BaulkBalls = { Ball, css, COLOURS };
}());
