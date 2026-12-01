import { useEffect, useRef } from "react";
import { usePlayer } from "../lib/player";
import { pulse, tickPulse, rgb, getFx, kickPulse } from "../lib/fx";

// Audio-reactive sigil on canvas. No shadowBlur anywhere (it is the single most expensive canvas
// feature): glow is faked with wider, fainter strokes. Everything reads the shared `pulse`.
//   crown of 24 thorn blades (frequency bins) + counter-rotating inner crown + twin triangles
//   beat -> shockwave rings, lightning thorns, chromatic split (accent / accent2 offset)
//   pointer -> blades near the cursor lunge toward it; click -> thump + lightning
const AMP_N = 13;
const TAU = Math.PI * 2;

export default function SigilVisualizer({ className = "", yieldToNowPlaying = false }) {
  const wrap = useRef(null);
  const cv = useRef(null);

  useEffect(() => {
    const canvas = cv.current;
    const ctx = canvas.getContext("2d");
    let W = 0;
    let H = 0;
    let visible = true;
    const fit = () => {
      if (!wrap.current) return; // resize callback can fire once after unmount
      const r = wrap.current.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = r.width;
      H = r.height;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      canvas.style.width = W + "px";
      canvas.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap.current);
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(wrap.current);

    const amp = new Float32Array(AMP_N);
    const rnd = Math.random;
    const waves = []; // {r, life}
    const bolts = []; // {pts, life}
    const orbs = Array.from({ length: 40 }, () => ({
      a: rnd() * TAU,
      r: 0.52 + rnd() * 0.46,
      s: (rnd() < 0.5 ? -1 : 1) * (0.15 + rnd() * 0.5),
      z: 0.8 + rnd() * 1.6,
    }));
    const ptr = { a: 0, d: 9, inf: 0, tx: 0, ty: 0, ox: 0, oy: 0 };
    let rot = 0;
    let last = performance.now();
    let seenBeat = pulse.beatCount;
    let raf = 0;

    // ---- pointer (window-level, because overlays sit on top of the canvas) ----
    const onMove = (e) => {
      if (!W) return;
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - (r.left + r.width / 2);
      const y = e.clientY - (r.top + r.height / 2);
      const R = Math.min(W, H) / 2;
      ptr.a = Math.atan2(y, x);
      ptr.d = Math.hypot(x, y) / R;
      ptr.tx = Math.max(-1, Math.min(1, x / R));
      ptr.ty = Math.max(-1, Math.min(1, y / R));
    };
    const onDown = (e) => {
      const r = canvas.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      const R = Math.min(W, H) / 2;
      if (Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) > R) return;
      kickPulse(1);
      for (let i = 0; i < 4; i++) spawnBolt(R, rnd() * TAU);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });

    function spawnBolt(R, ang) {
      if (bolts.length > 9) bolts.shift();
      const pts = [];
      const n = 9;
      const r0 = R * 0.26;
      const r1 = R * (0.86 + rnd() * 0.1);
      let a = ang;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        a += (rnd() - 0.5) * 0.16;
        const r = r0 + (r1 - r0) * t;
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      bolts.push({ pts, life: 1 });
    }

    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || W < 2 || !visible) {
        last = now;
        return;
      }
      if (yieldToNowPlaying && usePlayer.getState().nowPlayingOpen) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const P = tickPulse(now);
      const L = getFx();
      const { bass, mid, treble, beat } = P;
      const A = P.ca;
      const B = P.cb;

      for (let j = 0; j < AMP_N; j++) {
        const v = P.live
          ? P.freq[1 + Math.floor(Math.pow(j / (AMP_N - 1), 1.55) * 190)] / 255
          : 0.18 + 0.1 * Math.sin(P.t * 1.6 + j * 0.55);
        amp[j] += (v - amp[j]) * 0.3;
      }
      rot += dt * (0.12 + treble * 1.1);
      ptr.inf += ((ptr.d < 1.25 ? 1 : 0) - ptr.inf) * Math.min(1, dt * 6);
      ptr.ox += (ptr.tx * ptr.inf - ptr.ox) * Math.min(1, dt * 5);
      ptr.oy += (ptr.ty * ptr.inf - ptr.oy) * Math.min(1, dt * 5);

      // beat events
      if (P.beatCount !== seenBeat) {
        seenBeat = P.beatCount;
        const R0 = Math.min(W, H) / 2;
        waves.push({ r: R0 * 0.28, life: 1 });
        if (waves.length > 5) waves.shift();
        if (L === 2) {
          const n = 2 + ((rnd() * 3) | 0);
          for (let i = 0; i < n; i++) spawnBolt(R0, rnd() * TAU);
        }
      }

      ctx.clearRect(0, 0, W, H);
      const R = (Math.min(W, H) / 2) * 0.92;
      const cx = W / 2 + ptr.ox * R * 0.035;
      const cy = H / 2 + ptr.oy * R * 0.035;
      const pt = (a, r, ox = 0) => ({ x: cx + ox + Math.cos(a) * r, y: cy + Math.sin(a) * r });

      const chrome = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      chrome.addColorStop(0, "#FFFFFF");
      chrome.addColorStop(0.35, "#B9C0CC");
      chrome.addColorStop(0.55, "#6F7787");
      chrome.addColorStop(0.78, "#E8ECF2");
      chrome.addColorStop(1, "#8A93A3");

      // halo (accent)
      const halo = ctx.createRadialGradient(cx, cy, R * 0.05, cx, cy, R * 1.02);
      halo.addColorStop(0, rgb(A, 0.12 + bass * 0.3 + beat * 0.15));
      halo.addColorStop(0.6, rgb(B, 0.05 + bass * 0.08));
      halo.addColorStop(1, rgb(B, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.02, 0, TAU);
      ctx.fill();

      // shockwaves
      for (let i = waves.length - 1; i >= 0; i--) {
        const w = waves[i];
        w.life -= dt * 1.5;
        w.r += R * dt * 1.15;
        if (w.life <= 0) {
          waves.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = rgb(i % 2 ? B : A, w.life * 0.55);
        ctx.lineWidth = 1 + w.life * 2;
        ctx.beginPath();
        ctx.arc(cx, cy, w.r, 0, TAU);
        ctx.stroke();
      }

      // ring + ticks
      ctx.strokeStyle = "rgba(232,236,242,.2)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.9, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = chrome;
      ctx.beginPath();
      const ticks = L === 0 ? 60 : 120;
      for (let i = 0; i < ticks; i++) {
        const a = (i / ticks) * TAU + rot * 0.2;
        const j = Math.min(AMP_N - 1, Math.floor((Math.abs(i - ticks / 2) / (ticks / 2)) * AMP_N));
        const len = R * 0.045 * (0.5 + amp[j] * 1.8 + treble) + (i % 10 === 0 ? R * 0.03 : 0);
        const p0 = pt(a, R * 0.9);
        const p1 = pt(a, R * 0.9 + len);
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
      }
      ctx.stroke();

      // crown of blades
      const crown = (M, a0, rv, rtOf, o) => {
        const d = TAU / M;
        ctx.beginPath();
        for (let k = 0; k < M; k++) {
          const th = a0 + k * d;
          const rt = rtOf(k, th);
          const ox = o.ox || 0;
          const v0 = pt(th - d / 2, rv, ox);
          const tip = pt(th, rt, ox);
          const v1 = pt(th + d / 2, rv, ox);
          if (k === 0) ctx.moveTo(v0.x, v0.y);
          const mr = (rv + rt) * 0.5 * 0.72;
          const c1 = pt(th - d * 0.26, mr, ox);
          const c2 = pt(th + d * 0.26, mr, ox);
          ctx.quadraticCurveTo(c1.x, c1.y, tip.x, tip.y);
          ctx.quadraticCurveTo(c2.x, c2.y, v1.x, v1.y);
        }
        ctx.closePath();
        if (o.fill) {
          ctx.fillStyle = o.fill;
          ctx.fill();
        }
        if (o.glow) {
          ctx.lineWidth = o.lw + 6;
          ctx.strokeStyle = rgb(A, 0.07 + bass * 0.16);
          ctx.stroke();
          ctx.lineWidth = o.lw + 2.5;
          ctx.strokeStyle = rgb(A, 0.16 + bass * 0.22);
          ctx.stroke();
        }
        ctx.lineWidth = o.lw;
        ctx.strokeStyle = o.stroke || chrome;
        ctx.stroke();
      };

      const a0 = -Math.PI / 2 + Math.sin(rot * 0.4) * 0.05;
      const lunge = (th) => {
        // blades near the pointer reach for it
        if (ptr.inf < 0.02) return 0;
        let df = Math.abs(((th - ptr.a + Math.PI * 3) % TAU) - Math.PI);
        return Math.exp(-(df * df) / 0.12) * ptr.inf * 0.17;
      };
      const outer = (k, th) => R * (0.5 + 0.4 * amp[k <= 12 ? k : 24 - k] + 0.04 * bass + lunge(th));

      if (L > 0 && beat > 0.06) {
        const sp = beat * R * 0.035;
        crown(24, a0, R * (0.27 + bass * 0.05), outer, { lw: 1.2, ox: -sp, stroke: rgb(A, beat * 0.7) });
        crown(24, a0, R * (0.27 + bass * 0.05), outer, { lw: 1.2, ox: sp, stroke: rgb(B, beat * 0.7) });
      }
      crown(24, a0, R * (0.27 + bass * 0.05), outer, { lw: 1.4, fill: rgb(A, 0.05 + bass * 0.05), glow: L > 0 });
      crown(12, -a0 + rot * 0.35, R * 0.15, (k) => R * (0.27 + 0.08 * (mid + amp[(k * 2) % AMP_N] * 0.6)), {
        lw: 1.1,
        fill: rgb(B, 0.09),
        glow: false,
        stroke: chrome,
      });

      // twin triangles (mids)
      ctx.lineWidth = 1;
      for (const s of [1, -1]) {
        const r = R * (0.46 + mid * 0.1);
        ctx.strokeStyle = s > 0 ? rgb(A, 0.7) : rgb(B, 0.7);
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const p = pt(s * rot * 0.5 + (i * TAU) / 3 + (s > 0 ? -Math.PI / 2 : Math.PI / 2), r);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.stroke();
      }

      // cross-axis spikes
      ctx.strokeStyle = "rgba(232,236,242,.35)";
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + a0 + Math.PI / 2;
        const p0 = pt(a, R * 0.12);
        const p1 = pt(a, R * (0.97 + treble * 0.05));
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
      }
      ctx.stroke();

      ctx.globalCompositeOperation = "lighter";

      // orbiting sparks
      if (L > 0) {
        const n = L === 2 ? orbs.length : 16;
        ctx.fillStyle = rgb(B, 0.8);
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const o = orbs[i];
          o.a += o.s * dt * (0.5 + treble * 3 + bass);
          const p = pt(o.a, R * (o.r + bass * 0.04));
          ctx.moveTo(p.x + o.z, p.y);
          ctx.lineTo(p.x, p.y + o.z);
          ctx.lineTo(p.x - o.z, p.y);
          ctx.lineTo(p.x, p.y - o.z);
        }
        ctx.fill();
      }

      // lightning thorns
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.life -= dt * 3.4;
        if (b.life <= 0) {
          bolts.splice(i, 1);
          continue;
        }
        ctx.lineJoin = "miter";
        ctx.beginPath();
        b.pts.forEach(([x, y], k) => (k ? ctx.lineTo(cx + x, cy + y) : ctx.moveTo(cx + x, cy + y)));
        ctx.lineWidth = 4;
        ctx.strokeStyle = rgb(B, b.life * 0.25);
        ctx.stroke();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = rgb([255, 255, 255], b.life * 0.9);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = "source-over";

      // core
      const cr = R * (0.05 + bass * 0.07 + beat * 0.03);
      const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, cr * 2.4);
      core.addColorStop(0, "#FFFFFF");
      core.addColorStop(0.3, rgb(A, 0.9));
      core.addColorStop(1, rgb(A, 0));
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, cr * 2.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.moveTo(cx, cy - cr * 1.5);
      ctx.lineTo(cx + cr, cy);
      ctx.lineTo(cx, cy + cr * 1.5);
      ctx.lineTo(cx - cr, cy);
      ctx.closePath();
      ctx.fill();
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [yieldToNowPlaying]);

  return (
    <div ref={wrap} className={`relative aspect-square ${className}`}>
      <canvas ref={cv} className="absolute inset-0" />
    </div>
  );
}

// ------------------------------------------------------------------------------------------
// Thorn spectrum: a row of mirrored blades rising from the bottom edge, accent-lit.
export function ThornSpectrum({ className = "" }) {
  const wrap = useRef(null);
  const cv = useRef(null);
  useEffect(() => {
    const canvas = cv.current;
    const ctx = canvas.getContext("2d");
    let W = 0;
    let H = 0;
    const fit = () => {
      if (!wrap.current) return; // resize callback can fire once after unmount
      const r = wrap.current.getBoundingClientRect();
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      W = r.width;
      H = r.height;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      canvas.style.width = W + "px";
      canvas.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap.current);
    const N = 72;
    const amp = new Float32Array(N);
    const tip = new Float32Array(N);
    let last = performance.now();
    let raf = 0;
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || W < 2) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const P = tickPulse(now);
      const A = P.ca;
      const B = P.cb;
      ctx.clearRect(0, 0, W, H);
      const half = (N - 1) / 2;
      const step = W / (N - 1);
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        const d = Math.abs(i - half) / half; // 0 center .. 1 edge
        const v = P.live
          ? Math.min(1, (P.freq[2 + Math.floor(Math.pow(d, 1.35) * 150)] / 255) * (1.05 + d * 1.1))
          : 0.1 + 0.08 * Math.sin(P.t * 1.4 + i * 0.35);
        amp[i] += (v - amp[i]) * (v > amp[i] ? 0.5 : 0.14);
        tip[i] = Math.max(amp[i], tip[i] - dt * 0.35);
        const h = amp[i] * H * 0.95 + 2;
        const x = i * step;
        ctx.moveTo(x - step * 0.42, H);
        ctx.lineTo(x, H - h);
        ctx.lineTo(x + step * 0.42, H);
      }
      const g = ctx.createLinearGradient(0, H, 0, 0);
      g.addColorStop(0, rgb(B, 0.3));
      g.addColorStop(0.6, rgb(A, 0.8));
      g.addColorStop(1, rgb([255, 255, 255], 0.95));
      ctx.fillStyle = g;
      ctx.fill();
      // falling tip diamonds
      ctx.fillStyle = rgb(A, 0.9);
      ctx.beginPath();
      for (let i = 0; i < N; i += 2) {
        const y = H - tip[i] * H * 0.95 - 7;
        const x = i * step;
        ctx.moveTo(x, y - 2.5);
        ctx.lineTo(x + 1.8, y);
        ctx.lineTo(x, y + 2.5);
        ctx.lineTo(x - 1.8, y);
      }
      ctx.fill();
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);
  return (
    <div ref={wrap} className={`pointer-events-none ${className}`}>
      <canvas ref={cv} className="block" />
    </div>
  );
}
