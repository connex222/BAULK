/*
 * BAULK sound. Real recordings are used when they exist in /assets/sfx/ (see BAULK_BIBLE.md).
 * Until then every sound is modelled from the physics of the thing making it: the hard phenolic
 * "clack" of two balls, the dull thud of a rubber cushion, a ball dropping through a pocket and
 * rattling down the return, the leather tip on the cue ball, and balls rolling over cloth.
 */
(function () {
  'use strict';
  let ctx = null, master = null, comp = null, crowdBus = null, rollGain = null, rollFilter = null, muted = false;
  const bufs = {}, samples = {};
  const SAMPLE_FILES = {
    click: ['ball_click_1', 'ball_click_2', 'ball_click_3', 'ball_click_4'],
    cushion: ['cushion_1', 'cushion_2'],
    pocket: ['pocket_drop_1', 'pocket_drop_2'],
    cue: ['cue_strike_1', 'cue_strike_2'],
    roll: ['rolling_loop'],
    cheer: ['crowd_cheer'], roar: ['crowd_roar'], groan: ['crowd_groan'], ooh: ['crowd_ooh'], applause: ['crowd_applause'],
    join: ['ui_join'], turn: ['ui_turn'], win: ['sting_win'], foul: ['sting_foul'],
    ambience: ['ambience_hall'], music: ['music_lobby']
  };

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor();
    // Gentle glue only: a fast, hard compressor "pumps" the announcer when the crowd roars under it (radio sound).
    comp.threshold.value = -10; comp.knee.value = 12; comp.ratio.value = 3;
    comp.attack.value = 0.02; comp.release.value = 0.3;
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9;
    master.connect(comp); comp.connect(ctx.destination);
    crowdBus = ctx.createGain(); crowdBus.gain.value = 1; crowdBus.connect(master);
    build();
    loadSamples();
    voProbe();
    startRolling();
  }

  /* --------------------------------------------------- modelled sounds */
  function make(sec, fn) {
    const sr = ctx.sampleRate, n = Math.floor(sec * sr), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    fn(d, sr);
    let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
    if (peak > 0) for (let i = 0; i < n; i++) d[i] /= peak;
    return b;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function build() {
    // Ball on ball: very short, bright modal ring of a hard resin sphere.
    bufs.click = [0, 1, 2, 3].map(() => make(0.09, (d, sr) => {
      const modes = [[rnd(2500, 2900), 0.016, 1], [rnd(3700, 4300), 0.011, 0.7], [rnd(5200, 5900), 0.008, 0.5], [rnd(7200, 8100), 0.005, 0.35], [rnd(9800, 10800), 0.003, 0.2]];
      for (let i = 0; i < d.length; i++) {
        const t = i / sr; let v = 0;
        for (const [f, tau, a] of modes) v += a * Math.exp(-t / tau) * Math.sin(2 * Math.PI * f * t);
        v += (Math.random() * 2 - 1) * Math.exp(-t / 0.0009) * 0.9;
        d[i] = v;
      }
    }));
    // Cushion: rubber thud with a little wooden body from the rail.
    bufs.cushion = [0, 1].map(() => make(0.22, (d, sr) => {
      let lp = 0; const f0 = rnd(95, 125);
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        lp += 0.08 * ((Math.random() * 2 - 1) - lp);
        const body = Math.sin(2 * Math.PI * (f0 * t - 18 * t * t)) * Math.exp(-t / 0.05);
        const wood = Math.sin(2 * Math.PI * rnd(420, 440) * t) * Math.exp(-t / 0.018) * 0.35;
        d[i] = body + lp * 2.2 * Math.exp(-t / 0.025) + wood;
      }
    }));
    // Jaw: harder, clackier knock on the pocket facing.
    bufs.jaw = [make(0.16, (d, sr) => {
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        d[i] = Math.sin(2 * Math.PI * 680 * t) * Math.exp(-t / 0.02) + Math.sin(2 * Math.PI * 150 * t) * Math.exp(-t / 0.05) * 0.8 + (Math.random() * 2 - 1) * Math.exp(-t / 0.002) * 0.5;
      }
    })];
    // Pocket: drop into the leather, then the run down the ball return with a couple of knocks.
    bufs.pocket = [0, 1].map(() => make(1.35, (d, sr) => {
      let lp = 0, lp2 = 0;
      const knocks = [rnd(0.55, 0.7), rnd(0.85, 1.05)];
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        lp += 0.05 * ((Math.random() * 2 - 1) - lp);
        lp2 += 0.02 * (lp - lp2);
        let v = Math.sin(2 * Math.PI * (150 * t - 30 * t * t)) * Math.exp(-t / 0.07) * 1.2;
        v += (Math.random() * 2 - 1) * Math.exp(-t / 0.004) * 0.4;
        const run = t > 0.12 ? Math.min(1, (t - 0.12) * 6) * Math.exp(-(t - 0.12) / 0.45) : 0;
        v += lp2 * 9 * run * (0.75 + 0.25 * Math.sin(2 * Math.PI * 28 * t));
        for (const k of knocks) if (t > k) { const u = t - k; v += Math.sin(2 * Math.PI * 1900 * u) * Math.exp(-u / 0.01) * 0.45 + Math.sin(2 * Math.PI * 300 * u) * Math.exp(-u / 0.03) * 0.5; }
        d[i] = v;
      }
    }));
    // Leather tip on the cue ball.
    bufs.cue = [make(0.1, (d, sr) => {
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        d[i] = Math.sin(2 * Math.PI * 1050 * t) * Math.exp(-t / 0.008) + Math.sin(2 * Math.PI * 2300 * t) * Math.exp(-t / 0.004) * 0.6 + Math.sin(2 * Math.PI * 260 * t) * Math.exp(-t / 0.02) * 0.4 + (Math.random() * 2 - 1) * Math.exp(-t / 0.0015) * 0.7;
      }
    })];
    // Rolling cloth noise loop.
    bufs.roll = [make(2, (d) => { let a = 0, b = 0; for (let i = 0; i < d.length; i++) { a += 0.03 * ((Math.random() * 2 - 1) - a); b += 0.3 * (a - b); d[i] = b + (Math.random() * 2 - 1) * 0.02; } })];
    // Crowd fallback: a swelling room roar.
    bufs.cheer = [make(2.2, (d, sr) => { let a = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; a += 0.12 * ((Math.random() * 2 - 1) - a); const env = Math.min(1, t * 4) * Math.exp(-Math.max(0, t - 0.5) / 0.7); d[i] = a * env * (0.8 + 0.2 * Math.sin(2 * Math.PI * 7 * t)); } })];
  }

  function loadSamples() {
    for (const [key, names] of Object.entries(SAMPLE_FILES)) {
      for (const n of names) {
        fetch('/assets/sfx/' + n + '.mp3?v=' + (key === 'pocket' ? 5 : 4)).then(r => r.ok ? r.arrayBuffer() : null).then(ab => {
          if (!ab) return;
          return new Promise(res => ctx.decodeAudioData(ab, res, () => res(null))).then(b => { if (b) (samples[key] = samples[key] || []).push(b); if (key === 'ambience' && b) loopAmbience(); if (key === 'roll' && b) useRollingSample(b); if (key === 'music' && b && musicWanted) music(true); });
        }).catch(() => {});
      }
    }
  }

  function play(buf, gain, rate, pan, when, out) {
    if (!ctx || !buf) return;
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate || 1;
    const g = ctx.createGain(); g.gain.value = gain;
    let node = g;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan || 0)); g.connect(p); node = p; }
    src.connect(g); node.connect(out || master);
    src.start(when || 0);
  }
  const pick = (key) => {
    const s = samples[key]; if (s && s.length) return { buf: s[Math.floor(Math.random() * s.length)], real: true };
    const b = bufs[key]; return b ? { buf: b[Math.floor(Math.random() * b.length)], real: false } : { buf: null };
  };

  /* ---------------------------------------------------------- public */
  const S = {
    init,
    get ready() { return !!ctx; },
    setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.9; },
    get muted() { return muted; },
    ball(v, pan) { const p = pick('click'); play(p.buf, Math.min(1, Math.pow(v / 3.2, 0.75)) * 0.9, p.real ? rnd(0.95, 1.05) : rnd(0.92, 1.08), pan); },
    cushion(v, pan) { const p = pick('cushion'); play(p.buf, Math.min(1, Math.pow(v / 3, 0.8)) * 0.7, rnd(0.92, 1.08), pan); },
    jaw(v, pan) { const p = samples.cushion ? pick('cushion') : { buf: bufs.jaw[0] }; play(p.buf, Math.min(1, v / 2.5) * 0.7, rnd(1.05, 1.2), pan); },
    pocket(v, pan) { const p = pick('pocket'); play(p.buf, 0.72 + Math.min(0.23, v / 8), rnd(0.95, 1.05), pan); },
    // Only the cue hitting the white: every ball and cushion contact after it has its own sound,
    // timed by the physics, so a pre-recorded break would double them up and drift out of sync.
    cue(v) { const p = pick('cue'); play(p.buf, Math.min(1, 0.25 + v / 6), rnd(0.95, 1.05), 0); },
    rolling(level) {
      if (!rollGain) return;
      const target = Math.min(0.5, level * 0.11);
      rollGain.gain.setTargetAtTime(target, ctx.currentTime, 0.06);
      rollFilter.frequency.setTargetAtTime(220 + Math.min(500, level * 120), ctx.currentTime, 0.1);
    },
    crowd(kind) {
      if (!ctx) return;
      const map = { huge: 'roar', big: 'cheer', groan: 'groan', foul: 'groan', gold: 'cheer', win: 'applause' };
      const key = map[kind]; if (!key) return;
      if (samples[key]) return play(samples[key][0], vo.ok ? 0.4 : 0.8, 1, 0, 0, crowdBus); // sits under the announcer
      if (key === 'roar' || key === 'cheer' || key === 'applause') play(bufs.cheer[0], key === 'roar' ? 0.35 : 0.22, key === 'roar' ? 0.9 : 1.1, 0);
      if (key === 'groan') tone([[220, 0], [174, 0.18]], 0.12, 'triangle', 0.5);
    },
    join() { if (samples.join) return play(samples.join[0], 0.6, 1, 0); tone([[660, 0], [990, 0.09]], 0.14, 'sine', 0.25); },
    turn() { if (samples.turn) return play(samples.turn[0], 0.5, 1, 0); tone([[880, 0]], 0.08, 'sine', 0.18); },
    win() { if (samples.win) return play(samples.win[0], 0.8, 1, 0); tone([[523, 0], [659, 0.12], [784, 0.24], [1047, 0.36]], 0.5, 'triangle', 0.3); },
    foul() { if (samples.foul) return play(samples.foul[0], 0.6, 1, 0); tone([[180, 0], [140, 0.15]], 0.18, 'square', 0.08); }
  };
  function tone(notes, dur, type, gain) {
    if (!ctx) return;
    for (const [f, at] of notes) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = f;
      const t0 = ctx.currentTime + at;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + 0.25);
      o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.3);
    }
  }
  let rollSrc = null;
  function startRolling() {
    rollFilter = ctx.createBiquadFilter(); rollFilter.type = 'lowpass'; rollFilter.frequency.value = 300; rollFilter.Q.value = 0.7;
    rollGain = ctx.createGain(); rollGain.gain.value = 0;
    rollFilter.connect(rollGain); rollGain.connect(master);
    loopRoll(bufs.roll[0]);
  }
  function loopRoll(buf) {
    if (rollSrc) { try { rollSrc.stop(); } catch (e) { /* already stopped */ } }
    rollSrc = ctx.createBufferSource(); rollSrc.buffer = buf; rollSrc.loop = true;
    rollSrc.connect(rollFilter); rollSrc.start();
  }
  // The recorded cloth rumble replaces the built-in one once it has loaded.
  function useRollingSample(buf) { if (rollFilter) loopRoll(buf); }
  let musicSrc = null, musicGain = null, musicWanted = false;
  const MUSIC_VOL = 0.6, MUSIC_DUCK = 0.15; // lobby music: clearly audible on TV speakers, ducked under the voice
  function music(on) {
    musicWanted = on;
    if (!ctx || !samples.music) return;
    if (on && !musicSrc) {
      musicSrc = ctx.createBufferSource(); musicSrc.buffer = samples.music[0]; musicSrc.loop = true;
      musicGain = ctx.createGain(); musicGain.gain.value = 0; musicSrc.connect(musicGain); musicGain.connect(master); musicSrc.start();
    }
    if (musicGain) musicGain.gain.setTargetAtTime(on ? MUSIC_VOL : 0, ctx.currentTime, 0.6);
  }
  S.music = music;
  let ambienceOn = false;
  function loopAmbience() {
    if (ambienceOn || !samples.ambience) return; ambienceOn = true;
    const src = ctx.createBufferSource(); src.buffer = samples.ambience[0]; src.loop = true;
    const g = ctx.createGain(); g.gain.value = 0.18; src.connect(g); g.connect(master); src.start();
  }

  /* ------------------------------------------------ announcer voice
   * One MP3 per line in /assets/vo/vo_<key>.mp3 (see lib/announcer.js). Optional: if the first
   * probe file is missing the announcer stays silent for the whole session. Lines queue one after
   * another; if the queue backs up, stale lines are dropped so the voice never lags the play. */
  const vo = { off: false, ok: false, probed: null, cache: {}, queue: [], busy: false };
  function voProbe() {
    if (!vo.probed) vo.probed = fetch('/assets/vo/vo_double.mp3?v=5', { method: 'HEAD' }).then(r => { vo.off = !r.ok; vo.ok = r.ok; }).catch(() => { vo.off = true; });
    return vo.probed;
  }
  function voLoad(key) {
    if (!vo.cache[key]) vo.cache[key] = fetch('/assets/vo/vo_' + key + '.mp3?v=5').then(r => r.ok ? r.arrayBuffer() : null)
      .then(ab => ab && new Promise(res => ctx.decodeAudioData(ab, res, () => res(null)))).catch(() => null);
    return vo.cache[key];
  }
  function voNext() {
    if (vo.busy || !vo.queue.length) return;
    const item = vo.queue.shift();
    if (performance.now() - item.at > 4000) return voNext(); // too late to be useful
    vo.busy = true;
    voLoad(item.key).then(buf => {
      if (!buf || !ctx) { vo.busy = false; return voNext(); }
      const src = ctx.createBufferSource(); src.buffer = buf;
      const g = ctx.createGain(); g.gain.value = 1.0; src.connect(g); g.connect(master);
      if (musicGain && musicWanted) musicGain.gain.setTargetAtTime(MUSIC_DUCK, ctx.currentTime, 0.1); // duck the music under the voice
      if (crowdBus) crowdBus.gain.setTargetAtTime(0.3, ctx.currentTime, 0.05); // and the crowd, so the voice stays clear
      src.onended = () => {
        vo.busy = false;
        if (musicGain && musicWanted) musicGain.gain.setTargetAtTime(MUSIC_VOL, ctx.currentTime, 0.4);
        if (crowdBus && !vo.queue.length) crowdBus.gain.setTargetAtTime(1, ctx.currentTime, 0.3);
        setTimeout(voNext, 120);
      };
      src.start();
    });
  }
  /** Say one or more lines in order, e.g. S.say('table_round', 'break_granny_pots'). */
  S.say = function (...keys) {
    if (!ctx || muted) return;
    voProbe().then(() => {
      if (vo.off) return;
      for (const key of keys) if (key) { vo.queue.push({ key, at: performance.now() }); voLoad(key); }
      while (vo.queue.length > 3) vo.queue.shift();
      voNext();
    });
  };
  Object.defineProperty(S, 'voiceOn', { get: () => vo.ok && !muted });
  Object.defineProperty(S, 'voiceBusy', { get: () => vo.busy || vo.queue.length > 0 });
  /** Fetch lines ahead of time (player names when the match starts). */
  S.preloadVoice = function (keys) { if (!ctx) return; voProbe().then(() => { if (!vo.off) keys.forEach(voLoad); }); };
  window.BaulkSound = S;
}());
