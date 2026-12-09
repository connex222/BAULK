/*
 * BAULK shot playback: turns the server's shot recording into one timeline per ball.
 * Shared by the TV and the phone (served at /shared/playback.js) and by the tests.
 *
 * The recording lists a ball only when it has moved, so a ball at rest has no entries until it is
 * hit. Each timeline therefore gets a "still here" point just before the ball's first new position,
 * otherwise drawing would slide the ball from the start of the shot. Exact ball-on-ball contact
 * points ("keys") are merged in too, so the hit lands on the right frame even at full power.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BaulkPlayback = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function buildTracks(start, rec) {
    const tracks = new Map();
    for (const b of start) tracks.set(b.id, [[0, b.x, b.y]]);
    const step = rec.frameStep, end = rec.duration;
    rec.frames.forEach((f, i) => {
      const t = Math.min(i * step, end);
      for (let k = 0; k < f.length; k += 3) {
        const tr = tracks.get(f[k]); if (!tr) continue;
        const last = tr[tr.length - 1];
        // Not listed in between means it did not move: hold it still until the frame before.
        const hold = t - step;
        if (hold > last[0] + 1e-6) tr.push([hold, last[1], last[2]]);
        tr.push([t, f[k + 1] / 10000, f[k + 2] / 10000]);
      }
    });
    for (const key of rec.keys || []) {
      for (let k = 1; k < key.length; k += 3) {
        const tr = tracks.get(key[k]); if (!tr) continue;
        tr.push([key[0], key[k + 1] / 10000, key[k + 2] / 10000]);
      }
    }
    for (const e of rec.events || []) {
      if (e.k === 'p' && tracks.has(e.id)) tracks.get(e.id).push([e.t, e.x, e.y]);
    }
    for (const tr of tracks.values()) { tr.sort((a, b) => a[0] - b[0]); tr.idx = 0; }
    return tracks;
  }
  /** Position of a ball at time t (seconds) on its timeline; tr.idx is a moving cursor. */
  function at(tr, t) {
    if (t < tr[tr.idx][0]) tr.idx = 0;
    while (tr.idx < tr.length - 1 && tr[tr.idx + 1][0] <= t) tr.idx++;
    const a = tr[tr.idx], b = tr[Math.min(tr.length - 1, tr.idx + 1)];
    if (b === a || b[0] <= a[0]) return [a[1], a[2]];
    const k = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0])));
    return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }
  const dropDuration = 0.19;
  function pocketPose(event, hole, t) {
    const k = Math.min(1, Math.max(0, (t - event.t) / dropDuration));
    const glide = k * (2 - k);
    return { x: event.x + (hole[0] - event.x) * glide, y: event.y + (hole[1] - event.y) * glide,
      scale: 1 - k * k, shade: k * 0.9, hidden: k >= 1 };
  }
  return { buildTracks, at, pocketPose, dropDuration };
}));
