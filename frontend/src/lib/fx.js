// CYBERSIGIL FX engine (framework-free so it stays fast and testable).
//  - pulse        : ONE audio sample per frame shared by every visual (bass/mid/treble + beat detection)
//  - accent       : every track gets its own sigil colour pair, lerped smoothly
//  - startFX()    : full-screen canvas: rising embers, thorn-spark cursor trail, click bursts, beat edge-glow
//  - beatTarget() : make any DOM element thump on the beat (direct style writes, no React re-render)
//  - fx level     : 0 off / 1 low / 2 max, persisted, and auto-downgraded if the machine can't keep up
import { sampleSpectrum, bands, BIN_COUNT } from "./audio";
import { hash } from "./util";
import { isNative } from "./server";

// ------------------------------------------------------------------ level --
const KEY = "cybersigil:fx";
const listeners = new Set();
const reduced = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
// phones default to LOW (fewer particles, no beat edge-glow); desktop to MAX
let level = isNative() || (typeof innerWidth !== "undefined" && innerWidth < 768) ? 1 : 2;
try {
  const v = localStorage.getItem(KEY);
  if (v != null) level = Math.min(2, Math.max(0, parseInt(v, 10) || 0));
} catch {}
if (reduced) level = 0;

export const getFx = () => level;
export const subscribeFx = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export function setFx(n, persist = true) {
  level = n;
  if (persist) {
    try {
      localStorage.setItem(KEY, String(n));
    } catch {}
  }
  if (n === 0) resetTargets();
  listeners.forEach((f) => f());
}
export const cycleFx = () => setFx((level + 2) % 3); // max -> low -> off -> max
export const FX_LABEL = ["off", "low", "max"];

// ----------------------------------------------------------------- accent --
const PAL = [
  [[255, 32, 72], [168, 85, 255]], // blood -> ultraviolet
  [[168, 85, 255], [56, 189, 248]], // ultraviolet -> ice
  [[255, 45, 170], [168, 85, 255]], // hot magenta -> ultraviolet
  [[74, 222, 128], [56, 189, 248]], // toxic -> ice
  [[255, 96, 40], [255, 32, 72]], // ember -> blood
  [[56, 189, 248], [255, 32, 72]], // ice -> blood
];
export const accentFor = (track) => (track ? PAL[hash(track.videoId || track.title || "") % PAL.length] : PAL[0]);

let goal = PAL[0];
const shown = { a: [...PAL[0][0]], b: [...PAL[0][1]] };
export function applyAccent(track) {
  goal = accentFor(track);
  if (typeof document === "undefined") return;
  const st = document.documentElement.style;
  st.setProperty("--accent", goal[0].join(" "));
  st.setProperty("--accent2", goal[1].join(" "));
}
const lerp3 = (cur, to, k) => {
  for (let i = 0; i < 3; i++) cur[i] += (to[i] - cur[i]) * k;
};
export const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

// ------------------------------------------------------------------ pulse --
export const pulse = {
  bass: 0,
  mid: 0,
  treble: 0,
  beat: 0, // 1 on a detected beat, decays to 0
  beatCount: 0,
  live: false,
  freq: new Uint8Array(BIN_COUNT),
  ca: shown.a,
  cb: shown.b,
  t: 0,
};
let playingFn = () => false;
export const bindPlaying = (fn) => {
  playingFn = fn;
};
let lastNow = -1;
let lastT = 0;
let avgBass = 0;
let lastBeatAt = 0;
let kick = 0;
export const kickPulse = (v = 1) => {
  kick = Math.max(kick, v);
};

// call once per frame from any visual; repeated calls in the same frame are free
export function tickPulse(now) {
  if (now === lastNow) return pulse;
  lastNow = now;
  const dt = Math.min(0.05, Math.max(0.001, (now - (lastT || now)) / 1000));
  lastT = now;
  pulse.t += dt;
  lerp3(shown.a, goal[0], Math.min(1, dt * 3));
  lerp3(shown.b, goal[1], Math.min(1, dt * 3));

  let bass = 0;
  let mid = 0;
  let treble = 0;
  const live = playingFn() && sampleSpectrum(pulse.freq);
  if (live) {
    const b = bands(pulse.freq);
    bass = b.bass;
    mid = b.mid;
    treble = b.treble;
    if (bass + mid + treble < 0.01) pulse.live = false;
    else pulse.live = true;
  } else pulse.live = false;

  if (!pulse.live) {
    const t = pulse.t;
    bass = 0.1 + 0.05 * Math.sin(t * 1.2);
    mid = 0.1 + 0.04 * Math.sin(t * 0.9 + 1);
    treble = 0.06 + 0.03 * Math.sin(t * 1.7 + 2);
  }
  // manual thump (click on the sigil) works even when nothing plays
  kick *= Math.exp(-dt * 5);
  bass = Math.max(bass, kick * 0.95);

  // beat = bass spike over its own running average
  avgBass += (bass - avgBass) * Math.min(1, dt * 2.5);
  const spike = bass > avgBass * 1.22 + 0.05 && bass > 0.3;
  if (spike && now - lastBeatAt > 190) {
    lastBeatAt = now;
    pulse.beat = Math.min(1, 0.55 + bass * 0.6);
    pulse.beatCount++;
  } else if (kick > 0.85 && now - lastBeatAt > 120) {
    lastBeatAt = now;
    pulse.beat = 1;
    pulse.beatCount++;
  }
  pulse.beat *= Math.exp(-dt * 7);
  if (pulse.beat < 0.004) pulse.beat = 0;

  const k = Math.min(1, dt * 16);
  pulse.bass += (bass - pulse.bass) * k;
  pulse.mid += (mid - pulse.mid) * k;
  pulse.treble += (treble - pulse.treble) * k;
  return pulse;
}

// ---------------------------------------------------------- beat targets --
const targets = new Set();
function resetTargets() {
  targets.forEach((t) => {
    t.el.style.transform = "";
  });
}
export function beatTarget(el, amount = 0.05) {
  if (!el) return () => {};
  const t = { el, amount };
  targets.add(t);
  return () => {
    targets.delete(t);
    el.style.transform = "";
  };
}

// --------------------------------------------------------------- FX canvas --
export function startFX(canvas) {
  const ctx = canvas.getContext("2d");
  let W = 0;
  let H = 0;
  const fit = () => {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  fit();
  window.addEventListener("resize", fit);

  const embers = [];
  const sparks = [];
  const shards = [];
  const rings = [];
  const rnd = Math.random;

  const newEmber = (fromBottom) => ({
    x: rnd() * W,
    y: fromBottom ? H + 10 : rnd() * H,
    vy: 10 + rnd() * 26,
    sway: 8 + rnd() * 22,
    ph: rnd() * 6.28,
    sz: 1.2 + rnd() * 2.6,
    life: rnd(),
    hot: rnd() < 0.35,
  });

  const diamond = (x, y, r, rot = 0) => {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    ctx.moveTo(x + c * r * 1.6, y + s * r * 1.6);
    ctx.lineTo(x - s * r * 0.5, y + c * r * 0.5);
    ctx.lineTo(x - c * r * 1.6, y - s * r * 1.6);
    ctx.lineTo(x + s * r * 0.5, y - c * r * 0.5);
    ctx.closePath();
  };

  // pointer
  let lx = -1;
  let ly = -1;
  const onMove = (e) => {
    if (level === 0) return;
    if (lx < 0) {
      lx = e.clientX;
      ly = e.clientY;
      return;
    }
    const dx = e.clientX - lx;
    const dy = e.clientY - ly;
    const d = Math.hypot(dx, dy);
    if (d < 16) return;
    lx = e.clientX;
    ly = e.clientY;
    const n = level === 2 ? 2 : 1;
    for (let i = 0; i < n && sparks.length < 70; i++) {
      sparks.push({
        x: lx + (rnd() - 0.5) * 6,
        y: ly + (rnd() - 0.5) * 6,
        vx: dx * 0.6 + (rnd() - 0.5) * 40,
        vy: dy * 0.6 + (rnd() - 0.5) * 40 + 14,
        life: 1,
        dec: 1.1 + rnd() * 0.9,
        sz: 2 + rnd() * 3.5,
        rot: rnd() * 3,
        hot: rnd() < 0.5,
      });
    }
  };
  const onDown = (e) => {
    if (level === 0) return;
    const n = level === 2 ? 14 : 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rnd() * 0.3;
      const sp = 140 + rnd() * 220;
      shards.push({ x: e.clientX, y: e.clientY, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, hot: i % 2 === 0 });
    }
    rings.push({ x: e.clientX, y: e.clientY, r: 4, life: 1 });
  };
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerdown", onDown, { passive: true });

  let raf = 0;
  let last = performance.now();
  let slow = 0;
  let cleared = false;
  let seenBeat = 0;

  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    if (document.hidden) {
      last = now;
      return;
    }
    const raw = now - last;
    last = now;
    const dt = Math.min(0.05, raw / 1000);
    tickPulse(now);

    if (level === 0) {
      if (!cleared) {
        ctx.clearRect(0, 0, W, H);
        cleared = true;
      }
      return;
    }
    cleared = false;

    // adaptive quality: if the machine can't hold ~22fps for a couple of seconds, drop a level
    if (raw > 45) slow += raw / 1000;
    else slow = Math.max(0, slow - dt * 0.5);
    if (slow > 2.5 && level === 2) {
      slow = 0;
      setFx(1, false);
    }

    const A = pulse.ca;
    const B = pulse.cb;
    const max = level === 2 ? 46 : 20;
    while (embers.length < max) embers.push(newEmber(false));
    if (embers.length > max) embers.length = max;

    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";

    // beat edge glow (cheap: two gradients)
    if (level === 2 && pulse.beat > 0.02) {
      const w = 90 + pulse.beat * 140;
      const al = pulse.beat * 0.22;
      let g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, rgb(A, al));
      g.addColorStop(1, rgb(A, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, H);
      g = ctx.createLinearGradient(W, 0, W - w, 0);
      g.addColorStop(0, rgb(B, al));
      g.addColorStop(1, rgb(B, 0));
      ctx.fillStyle = g;
      ctx.fillRect(W - w, 0, w, H);
    }
    if (pulse.beatCount !== seenBeat) {
      seenBeat = pulse.beatCount;
      if (level === 2) for (let i = 0; i < 3; i++) embers.push({ ...newEmber(true), vy: 60 + rnd() * 90, life: 0.6 });
    }

    // embers
    const boost = 1 + pulse.bass * 2.2;
    for (const c of [false, true]) {
      ctx.beginPath();
      for (const e of embers) {
        if (e.hot !== c) continue;
        e.y -= e.vy * dt * boost;
        e.life += dt * 0.18;
        if (e.y < -12 || e.life > 1) Object.assign(e, newEmber(true), { life: 0 });
        const x = e.x + Math.sin(pulse.t * 0.8 + e.ph) * e.sway;
        diamond(x, e.y, e.sz * (1 + pulse.treble * 0.8), e.ph + pulse.t * 0.4);
      }
      ctx.fillStyle = rgb(c ? B : A, 0.28 + pulse.mid * 0.3);
      ctx.fill();
    }

    // cursor sparks
    for (const c of [false, true]) {
      ctx.beginPath();
      let any = false;
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life -= s.dec * dt;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        if (s.hot !== c) continue;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= 0.93;
        s.vy = s.vy * 0.93 + 22 * dt;
        diamond(s.x, s.y, s.sz * s.life, s.rot + (1 - s.life) * 3);
        any = true;
      }
      if (any) {
        ctx.fillStyle = rgb(c ? B : A, 0.85);
        ctx.fill();
      }
    }

    // click shards
    if (shards.length) {
      ctx.lineWidth = 1.5;
      ctx.lineCap = "round";
      for (let i = shards.length - 1; i >= 0; i--) {
        const s = shards[i];
        s.life -= dt * 2.2;
        if (s.life <= 0) {
          shards.splice(i, 1);
          continue;
        }
        const px = s.x;
        const py = s.y;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= 0.9;
        s.vy *= 0.9;
        ctx.strokeStyle = rgb(s.hot ? B : A, s.life);
        ctx.beginPath();
        ctx.moveTo(px - s.vx * 0.04, py - s.vy * 0.04);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      }
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life -= dt * 2.4;
      if (r.life <= 0) {
        rings.splice(i, 1);
        continue;
      }
      r.r += dt * 260;
      ctx.strokeStyle = rgb(A, r.life * 0.7);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, 6.283);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";

    // thump registered elements
    if (targets.size) {
      const b = pulse.beat * 0.6 + pulse.bass * 0.4;
      targets.forEach((t) => {
        t.el.style.transform = `scale(${(1 + b * t.amount).toFixed(4)})`;
      });
    }
  };
  raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", fit);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerdown", onDown);
  };
}
