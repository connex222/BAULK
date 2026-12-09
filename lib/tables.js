/*
 * BAULK tables: the 20 table shapes, their pockets and shared geometry.
 * Runs on the server (physics, rules) and in the browser (TV drawing, phone aiming),
 * so it has no dependencies. All units are metres. x runs right, y runs down the screen.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BaulkTables = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const R = 0.028575;            // ball radius (2.25 inch ball)
  const JAW = 0.125;             // standard pocket mouth, jaw to jaw
  const HOLE_R = 0.062;          // round "drop hole" pockets in the cloth

  /* ---------------------------------------------------------------- shapes */
  const circlePts = (cx, cy, r, from, to, n) => {
    const out = [];
    for (let i = 0; i <= n; i++) { const a = from + (to - from) * i / n; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return out;
  };
  const regular = (n, r, rot) => Array.from({ length: n }, (_, i) => {
    const a = rot + i * 2 * Math.PI / n; return [r * Math.cos(a), r * Math.sin(a)];
  });
  const star = (n, ro, ri, rot) => Array.from({ length: 2 * n }, (_, i) => {
    const a = rot + i * Math.PI / n, r = i % 2 ? ri : ro; return [r * Math.cos(a), r * Math.sin(a)];
  });
  const stadium = (hw, r) => [[-hw, -r], [0, -r], [hw, -r]].concat(circlePts(hw, 0, r, -Math.PI / 2, Math.PI / 2, 24).slice(1, 24),
    [[hw, r], [0, r], [-hw, r]], circlePts(-hw, 0, r, Math.PI / 2, 3 * Math.PI / 2, 24).slice(1, 24));
  const roundRect = (x0, y0, x1, y1, r) => circlePts(x1 - r, y0 + r, r, -Math.PI / 2, 0, 6).concat(circlePts(x1 - r, y1 - r, r, 0, Math.PI / 2, 6),
    circlePts(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, 6), circlePts(x0 + r, y0 + r, r, Math.PI, 3 * Math.PI / 2, 6));
  const heart = (k, n) => Array.from({ length: n }, (_, i) => {
    const t = i * 2 * Math.PI / n, sn = Math.sin(t);
    return [k * 16 * sn * sn * sn, -k * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) + 0.12];
  });

  // Each table: outline (cushion nose), pockets (by outline vertex index, or a hole in the cloth),
  // head = cue ball start, foot = rack apex, rackDir = which way the rack grows.
  const DEFS = [
    {
      id: 'local', cloth: '#1E7A3C', name: 'The Local', blurb: 'A proper pub table. Six pockets, no surprises.',
      outline: () => [[-1.12, -0.56], [0, -0.56], [1.12, -0.56], [1.12, 0.56], [0, 0.56], [-1.12, 0.56]],
      pockets: [0, 1, 2, 3, 4, 5], sideJaw: 0.135,
      head: [-0.56, 0], foot: [0.56, 0], rackDir: [1, 0]
    },
    {
      id: 'round', cloth: '#1D5FA8', name: 'Round Table', blurb: 'No corners to hide in. Five pockets round the edge.',
      outline: () => circlePts(0, 0, 0.8, 0, 2 * Math.PI, 80).slice(0, 80),
      pockets: [0, 16, 32, 48, 64],
      head: [-0.42, 0], foot: [0.16, 0], rackDir: [1, 0]
    },
    {
      id: 'honeycomb', cloth: '#8A1F2D', name: 'Honeycomb', blurb: 'Six sides, six corner pockets, angles everywhere.',
      outline: () => regular(6, 0.9, 0),
      pockets: [0, 1, 2, 3, 4, 5],
      head: [-0.46, 0], foot: [0.2, 0], rackDir: [1, 0]
    },
    {
      id: 'triangle', cloth: '#5B3A8C', name: 'Three Corners', blurb: 'Only three pockets. Make every one count.',
      outline: () => [[-1.1, 0.6], [0, -0.75], [1.1, 0.6]].reverse(),
      pockets: [0, 1, 2], jaw: 0.15,
      head: [0, 0.36], foot: [0, -0.02], rackDir: [0, -1]
    },
    {
      id: 'dogleg', cloth: '#127E7A', name: 'Dog-Leg', blurb: 'An L-shaped table with a corner you cannot see round.',
      outline: () => [[-1.1, -0.8], [-0.25, -0.8], [-0.25, 0], [1.1, 0], [1.1, 0.8], [0, 0.8], [-1.1, 0.8]],
      pockets: [0, 1, 2, 3, 4, 5, 6],
      head: [-0.68, 0.4], foot: [0.42, 0.4], rackDir: [1, 0]
    },
    {
      id: 'peanut', cloth: '#9C4A1A', name: 'The Peanut', blurb: 'Two round tables squeezed together. Mind the waist.',
      outline: () => {
        const d = 0.45, r = 0.55, b = Math.acos(-d / r);
        const right = circlePts(d, 0, r, -b, b, 40);                         // ends at the bottom waist
        const left = circlePts(-d, 0, r, Math.PI - b, Math.PI + b, 40);      // ends at the top waist
        return right.slice(0, 40).concat(left.slice(0, 40));
      },
      pockets: [0, 20, 40, 60],
      head: [-0.5, 0], foot: [0.36, 0], rackDir: [1, 0]
    },
    {
      id: 'cross', cloth: '#2D6B2F', name: 'Crossroads', blurb: 'A plus-shaped table. Eight pockets, four dead ends.',
      outline: () => {
        const a = 0.42, b = 1.12, c = 0.86;
        return [[-b, -a], [-a, -a], [-a, -c], [0, -c], [a, -c], [a, -a], [b, -a], [b, 0], [b, a], [a, a], [a, c], [0, c], [-a, c], [-a, a], [-b, a], [-b, 0]];
      },
      pockets: [1, 3, 5, 7, 9, 11, 13, 15],
      head: [-0.7, 0], foot: [0.44, 0], rackDir: [1, 0]
    },
    {
      id: 'diamond', cloth: '#2E3540', name: 'The Diamond', blurb: 'Four sharp corners. Tight pockets, wild angles.',
      outline: () => [[-1.18, 0], [0, -0.64], [1.18, 0], [0, 0.64]],
      pockets: [0, 1, 2, 3], jaw: 0.14,
      head: [-0.56, 0], foot: [0.24, 0], rackDir: [1, 0]
    },
    {
      id: 'bowtie', cloth: '#A3242E', name: 'Bow Tie', blurb: 'Pinched in the middle, with a pocket at each pinch.',
      outline: () => [[-1.12, -0.66], [0, -0.36], [1.12, -0.66], [1.12, 0.66], [0, 0.36], [-1.12, 0.66]],
      pockets: [0, 1, 2, 3, 4, 5],
      head: [-0.6, 0], foot: [0.5, 0], rackDir: [1, 0]
    },
    {
      id: 'swiss', cloth: '#C29A1E', name: 'Swiss Cheese', blurb: 'A normal table, then someone drilled four holes in it.',
      outline: () => [[-1.12, -0.56], [0, -0.56], [1.12, -0.56], [1.12, 0.56], [0, 0.56], [-1.12, 0.56]],
      pockets: [0, 1, 2, 3, 4, 5], sideJaw: 0.135,
      holes: [[-0.3, -0.27], [0.3, -0.27], [-0.3, 0.27], [0.3, 0.27]],
      head: [-0.6, 0], foot: [0.56, 0], rackDir: [1, 0]
    },
    /* ---- the second ten: odd shapes, islands, bumpers and one lonely pocket ---- */
    {
      id: 'star', cloth: '#B5562A', name: 'Five Star', blurb: 'A pocket on every point. The middle is a pinball machine.',
      outline: () => star(5, 1.0, 0.56, -Math.PI / 2),
      pockets: [0, 2, 4, 6, 8], jaw: 0.15,
      head: [0, 0.3], foot: [0, -0.1], rackDir: [0, -1]
    },
    {
      id: 'octagon', cloth: '#B02A2A', name: 'Stop Sign', blurb: 'Eight sides, eight pockets. Nowhere is safe.',
      outline: () => regular(8, 0.88, Math.PI / 8),
      pockets: [0, 1, 2, 3, 4, 5, 6, 7],
      head: [-0.48, 0], foot: [0.12, 0], rackDir: [1, 0]
    },
    {
      id: 'racetrack', cloth: '#3C6E2E', name: 'Racetrack', blurb: 'An oval with a barrier down the middle. Eight pockets, go the long way round.',
      outline: () => stadium(0.6, 0.62),
      pockets: [0, 1, 2, 14, 26, 27, 28, 40], sideJaw: 0.145,
      islands: [roundRect(-0.52, -0.075, 0.52, 0.075, 0.07)],
      head: [-0.8, -0.32], foot: [0.06, -0.33], rackDir: [1, 0]
    },
    {
      id: 'bumper', cloth: '#1F4FA0', name: 'Bumper Bar', blurb: 'A pub table with four pinball bumpers. They kick back.',
      outline: () => [[-1.12, -0.56], [0, -0.56], [1.12, -0.56], [1.12, 0.56], [0, 0.56], [-1.12, 0.56]],
      pockets: [0, 1, 2, 3, 4, 5], sideJaw: 0.135,
      bumpers: [[-0.28, -0.29, 0.065], [0.28, -0.29, 0.065], [-0.28, 0.29, 0.065], [0.28, 0.29, 0.065]],
      head: [-0.6, 0], foot: [0.56, 0], rackDir: [1, 0]
    },
    {
      id: 'doughnut', cloth: '#C0457A', name: 'The Doughnut', blurb: 'A round table with a hole in the middle. The hole is not a pocket.',
      outline: () => circlePts(0, 0, 0.9, 0, 2 * Math.PI, 72).slice(0, 72),
      pockets: [6, 18, 30, 42, 54, 66],
      islands: [circlePts(0, 0, 0.2, 0, 2 * Math.PI, 24).slice(0, 24)],
      head: [-0.55, -0.42], foot: [0.26, -0.42], rackDir: [1, 0]
    },
    {
      id: 'heart', cloth: '#9E1B4A', name: 'Sweetheart', blurb: 'All curves, with a drop pocket in the dip and one on the point.',
      outline: () => heart(0.055, 80),
      pockets: [14, 27, 53, 66], jaw: 0.14,
      holes: [[0, -0.06, 0.075], [0, 0.88, 0.075]],     // the dip and the point are too sharp for a mouth
      head: [0, 0.62], foot: [0, 0.32], rackDir: [0, -1]
    },
    {
      id: 'zigzag', cloth: '#2A7F8F', name: 'Zig-Zag', blurb: 'Two tables bolted together off-centre. Corners in odd places.',
      outline: () => [[-1.1, -0.65], [0.35, -0.65], [0.35, -0.1], [1.1, -0.1], [1.1, 0.65], [-0.35, 0.65], [-0.35, 0.1], [-1.1, 0.1]],
      pockets: [0, 1, 3, 4, 5, 7],
      head: [-0.78, -0.3], foot: [0.48, 0.27], rackDir: [1, 0]
    },
    {
      id: 'giant', cloth: '#185C34', name: 'The Big One', blurb: 'A table so long you need a taxi to the other end.',
      outline: () => [[-1.55, -0.78], [0, -0.78], [1.55, -0.78], [1.55, 0.78], [0, 0.78], [-1.55, 0.78]],
      pockets: [0, 1, 2, 3, 4, 5], sideJaw: 0.15, jaw: 0.145,
      head: [-0.85, 0], foot: [0.8, 0], rackDir: [1, 0]
    },
    {
      id: 'lastorders', cloth: '#6B4A2B', name: 'Last Orders', blurb: 'One pocket, slap in the middle. Roll them in gently: fast balls skim over.',
      outline: () => [[-1.0, -0.52], [1.0, -0.52], [1.0, 0.52], [-1.0, 0.52]],
      pockets: [],
      holes: [[0, 0, 0.13]],
      head: [-0.55, 0], foot: [0.45, 0], rackDir: [1, 0]
    },
    {
      id: 'horseshoe', cloth: '#7A6A1E', name: 'Horseshoe', blurb: 'A U-shaped table. Lucky for some.',
      outline: () => [[-1.1, -0.65], [1.1, -0.65], [1.1, -0.2], [0.1, -0.2], [0.1, 0.2], [1.1, 0.2], [1.1, 0.65], [-1.1, 0.65]],
      pockets: [0, 1, 2, 5, 6, 7],
      head: [0.62, -0.44], foot: [-0.3, -0.1], rackDir: [-1, 0]
    }
  ];

  /* -------------------------------------------------------------- building */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const mul = (a, k) => [a[0] * k, a[1] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const len = a => Math.sqrt(a[0] * a[0] + a[1] * a[1]);
  const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };

  function signedArea(p) {
    let s = 0;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }
    return s / 2;
  }

  function pointInPolygon(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  }

  function build(def) {
    let pts = def.outline().map(p => [+p[0].toFixed(6), +p[1].toFixed(6)]);
    // Make the outline run so the table interior is on the left of each edge (positive area in y-down space).
    let pocketIdx = def.pockets.slice();
    if (signedArea(pts) < 0) {
      const n = pts.length;
      pts = pts.slice().reverse();
      pocketIdx = pocketIdx.map(i => (n - 1 - i));
    }
    const n = pts.length;
    const cum = [0];
    for (let i = 0; i < n; i++) cum.push(cum[i] + len(sub(pts[(i + 1) % n], pts[i])));
    const total = cum[n];
    const at = s => {
      s = ((s % total) + total) % total;
      let i = 0;
      while (i < n - 1 && cum[i + 1] < s) i++;
      const a = pts[i], b = pts[(i + 1) % n], l = cum[i + 1] - cum[i];
      return add(a, mul(sub(b, a), l ? (s - cum[i]) / l : 0));
    };
    // Outward normal of an edge direction (interior is on the left when area > 0 in y-down coords).
    const outward = d => norm([d[1], -d[0]]);

    const pockets = [];
    for (const vi of pocketIdx.sort((a, b) => a - b)) {
      const v = pts[vi], prev = pts[(vi - 1 + n) % n], next = pts[(vi + 1) % n];
      const d1 = norm(sub(v, prev)), d2 = norm(sub(next, v));
      const turn = d1[0] * d2[1] - d1[1] * d2[0];              // >0 convex, <0 concave (interior on left)
      const cosA = Math.max(-1, Math.min(1, -dot(d1, d2)));
      let interior = Math.acos(cosA);                            // interior angle for convex corners
      if (turn < 0) interior = 2 * Math.PI - interior;
      const straight = Math.abs(turn) < 0.08;
      const jaw = straight ? (def.sideJaw || def.jaw || JAW) : (def.jaw || JAW);
      let h = straight ? jaw / 2 : jaw / (2 * Math.sin(interior / 2));
      // Real corners: keep the cut inside the two edges. Curves are made of tiny edges, so no limit there.
      const shortEdge = Math.min(len(sub(v, prev)), len(sub(next, v)));
      if (shortEdge > 0.2) h = Math.min(h, 0.42 * shortEdge);
      else h = Math.min(h, jaw * 0.75);                         // a cusp in a curve (the heart's dip and point)
      const s = cum[vi];
      const A = at(s - h), B = at(s + h);
      const mid = mul(add(A, B), 0.5);
      const nrm = outward(sub(B, A));
      const tan = norm(sub(B, A));
      const half = len(sub(B, A)) / 2;
      const depth = turn > 0 && !straight ? dot(sub(v, mid), nrm) : 0;
      let holeR = Math.max(half * 1.18, 0.07);
      let hole = add(mid, mul(nrm, Math.max(depth * 0.55, holeR * 0.55)));
      if (turn < 0 && !straight) {           // inside corner: the hole must also swallow the corner itself
        hole = add(mid, mul(nrm, 0.012));
        holeR = Math.max(half * 1.25, len(sub(v, hole)) + 0.012);
      }
      pockets.push({ kind: 'mouth', s0: s - h, s1: s + h, A, B, mid, n: nrm, t: tan, half, hole, holeR, vertex: v });
    }
    for (const hp of def.holes || []) pockets.push({ kind: 'hole', hole: [hp[0], hp[1]], holeR: hp[2] || HOLE_R, mid: [hp[0], hp[1]] });

    // Cushion segments: the outline with pocket mouths cut out, plus short jaw facings.
    const segs = [];
    const mouths = pockets.filter(p => p.kind === 'mouth').sort((a, b) => a.s0 - b.s0);
    const cuts = mouths.map(p => [p.s0, p.s1]);
    const isCut = s => cuts.some(([a, b]) => {
      const k = ((s - a) % total + total) % total; return k > 1e-9 && k < (b - a) - 1e-9;
    });
    const breakpoints = new Set();
    for (let i = 0; i <= n; i++) breakpoints.add(cum[i]);
    for (const [a, b] of cuts) { breakpoints.add(((a % total) + total) % total); breakpoints.add(((b % total) + total) % total); }
    const bp = Array.from(breakpoints).sort((a, b) => a - b);
    for (let i = 0; i < bp.length - 1; i++) {
      const a = bp[i], b = bp[i + 1];
      if (b - a < 1e-7) continue;
      if (isCut((a + b) / 2)) continue;
      segs.push({ a: at(a + 1e-9), b: at(b - 1e-9), cushion: true });
    }
    for (const p of mouths) {
      for (const J of [p.A, p.B]) {
        const away = norm(sub(J, p.mid));
        const dir = norm(add(p.n, mul(away, 0.35)));
        segs.push({ a: J, b: add(J, mul(dir, 0.045)), facing: true });
      }
    }
    // Obstacles in the middle of the cloth: cushioned islands, and round pinball bumpers that kick.
    const obstacles = [];
    for (const isl of def.islands || []) obstacles.push({ kind: 'island', pts: isl.map(p => [+p[0].toFixed(6), +p[1].toFixed(6)]) });
    for (const [bx, by, br] of def.bumpers || []) obstacles.push({ kind: 'bumper', c: [bx, by], r: br, pts: circlePts(bx, by, br, 0, 2 * Math.PI, 20).slice(0, 20) });
    for (const ob of obstacles) {
      for (let i = 0; i < ob.pts.length; i++) segs.push({ a: ob.pts[i], b: ob.pts[(i + 1) % ob.pts.length], cushion: true, bumper: ob.kind === 'bumper' });
    }
    for (const s of segs) { const d = sub(s.b, s.a); s.len = len(d); s.d = mul(d, 1 / (s.len || 1)); }

    // Bounds and diamonds (rail sights) for drawing.
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (const p of pts) { minX = Math.min(minX, p[0]); minY = Math.min(minY, p[1]); maxX = Math.max(maxX, p[0]); maxY = Math.max(maxY, p[1]); }
    const sights = [];
    const sightStep = total / Math.max(12, Math.round(total / 0.28));
    for (let s = sightStep / 2; s < total; s += sightStep) {
      if (cuts.some(([a, b]) => { const k = ((s - a) % total + total) % total; return k < (b - a) + 0.05 || k > total - 0.05; })) continue;
      const p = at(s), q = at(s + 0.001);
      sights.push({ p, n: outward(sub(q, p)) });
    }

    return {
      id: def.id, name: def.name, blurb: def.blurb, cloth: def.cloth,
      outline: pts, pockets, segs, sights, obstacles,
      bounds: { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY },
      head: def.head.slice(), foot: def.foot.slice(), rackDir: norm(def.rackDir),
      pocketCount: pockets.length
    };
  }

  const TABLES = DEFS.map(build);
  const BY_ID = Object.fromEntries(TABLES.map(t => [t.id, t]));

  /* ----------------------------------------------------------- shared helpers */
  function closestOnSeg(p, s) {
    const k = Math.max(0, Math.min(s.len, dot(sub(p, s.a), s.d)));
    return add(s.a, mul(s.d, k));
  }

  /** True when a ball at p would be inside the table, clear of cushions, pockets and other balls. */
  function canPlace(table, p, balls, ignoreId) {
    if (!pointInPolygon(p, table.outline)) return false;
    for (const ob of table.obstacles) if (pointInPolygon(p, ob.pts)) return false;
    for (const s of table.segs) if (len(sub(p, closestOnSeg(p, s))) < R + 0.002) return false;
    for (const pk of table.pockets) {
      if (pk.kind === 'hole') { if (len(sub(p, pk.hole)) < pk.holeR + R) return false; }
      else if (len(sub(p, pk.mid)) < pk.half + R * 1.5) return false;
    }
    for (const b of balls || []) if (b.id !== ignoreId && len(sub(p, [b.x, b.y])) < 2 * R + 0.001) return false;
    return true;
  }

  /** Has a ball at p dropped into a pocket? Returns the pocket index or -1. */
  const SKIM = 1.7;                    // m/s: faster than this and a ball skims across a drop hole
  function pocketAt(table, p, speed) {
    for (let i = 0; i < table.pockets.length; i++) {
      const pk = table.pockets[i];
      if (pk.kind === 'hole') {
        const d = len(sub(p, pk.hole));
        // A quick ball skims straight across; a slow one drops in.
        if (d < pk.holeR && !(speed > SKIM)) return i;
        continue;
      }
      const rel = sub(p, pk.mid);
      const inMouth = Math.abs(dot(rel, pk.t)) < pk.half + R;
      // A ball fully over the visible opening has lost its support, even on a slow approach.
      if (!inMouth) continue;
      const dx = p[0] - pk.hole[0], dy = p[1] - pk.hole[1];
      if (dot(rel, pk.n) > R * 0.2 || dx * dx + dy * dy <= (pk.holeR - R) ** 2) return i;
    }
    return -1;
  }

  /** The baulk area: behind the line through the head spot, square to the rack direction. */
  function inBaulk(table, p) { return dot(sub(p, table.head), table.rackDir) <= 0.12; }

  /** Standard triangle rack positions (15 balls), apex first. */
  function rackSpots(table) {
    const d = table.rackDir, side = [-d[1], d[0]];
    const gap = 2 * R + 0.0006, row = gap * Math.sqrt(3) / 2;
    const out = [];
    for (let r = 0; r < 5; r++) for (let k = 0; k <= r; k++) {
      const off = (k - r / 2) * gap;
      out.push(add(add(table.foot, mul(d, r * row)), mul(side, off)));
    }
    return out;
  }

  /**
   * Aim guide: from the cue ball along a direction, where does it first touch a ball or a cushion?
   * Returns { t, point (cue ball centre at contact), ball (id) | null, objectDir, cueDir }.
   */
  function castAim(table, cue, dir, balls) {
    dir = norm(dir);
    let best = { t: 50, ball: null, normal: null };
    for (const b of balls) {
      if (b.id === 0) continue;
      const f = sub(cue, [b.x, b.y]);
      const bq = dot(f, dir), c = dot(f, f) - 4 * R * R;
      const disc = bq * bq - c;
      if (disc < 0) continue;
      const t = -bq - Math.sqrt(disc);
      if (t > 1e-6 && t < best.t) best = { t, ball: b.id, target: [b.x, b.y] };
    }
    for (const s of table.segs) {
      const t = sweepSeg(cue, dir, s);
      if (t > 1e-6 && t < best.t) best = { t, ball: null, seg: s };
    }
    const point = add(cue, mul(dir, best.t));
    const out = { t: best.t, point, ball: best.ball };
    if (best.ball != null) {
      const od = norm(sub(best.target, point));
      out.objectDir = od;
      const along = dot(dir, od);
      const tangent = sub(dir, mul(od, along));
      out.cueDir = len(tangent) > 1e-4 ? norm(tangent) : null;
      out.cut = along;
    } else if (best.seg) {
      const c = closestOnSeg(point, best.seg);
      const nn = norm(sub(point, c));
      out.bounce = sub(dir, mul(nn, 2 * dot(dir, nn)));
    }
    return out;
  }
  function sweepSeg(p, d, s) {
    // Moving circle (radius R) against a segment: the side lines, then the two end caps.
    let best = Infinity;
    const nrm = [-s.d[1], s.d[0]];
    for (const sign of [1, -1]) {
      const nn = mul(nrm, sign);
      const dist0 = dot(sub(p, s.a), nn) - R;
      const vel = dot(d, nn);
      if (vel >= 0 || dist0 < -1e-9) continue;
      const t = dist0 / -vel;
      const hit = add(p, mul(d, t));
      const k = dot(sub(hit, s.a), s.d);
      if (k >= 0 && k <= s.len && t < best) best = t;
    }
    for (const e of [s.a, s.b]) {
      const f = sub(p, e), bq = dot(f, d), c = dot(f, f) - R * R, disc = bq * bq - c;
      if (disc < 0) continue;
      const t = -bq - Math.sqrt(disc);
      if (t > 0 && t < best) best = t;
    }
    return best;
  }

  return { R, TABLES, BY_ID, canPlace, pocketAt, inBaulk, rackSpots, castAim, pointInPolygon, closestOnSeg };
}));
