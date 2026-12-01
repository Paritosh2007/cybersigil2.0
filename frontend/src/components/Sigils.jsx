import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

// Shared paint: chrome gradient + glow filter. Rendered once in <App/>.
// NB: gradients are objectBoundingBox, so every stroked path below has a 2-D extent.
export function SigilDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <linearGradient id="chrome" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.35" stopColor="#B9C0CC" />
          <stop offset="0.55" stopColor="#6F7787" />
          <stop offset="0.78" stopColor="#E8ECF2" />
          <stop offset="1" stopColor="#8A93A3" />
        </linearGradient>
        {/* per-track accent -> accent2, follows --accent / --accent2 */}
        <linearGradient id="blood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "rgb(var(--accent))" }} />
          <stop offset="1" style={{ stopColor: "rgb(var(--accent2))" }} />
        </linearGradient>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
    </svg>
  );
}

// ---------------------------------------------------------------- corners ----
export function SigilCorner({ className = "", size = 56 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 72 72" fill="none" className={className} aria-hidden="true">
      <g stroke="url(#chrome)" strokeWidth="1.3" strokeLinejoin="miter" strokeLinecap="round">
        <path d="M2 70V20C2 10 10 2 20 2H70" />
        <path d="M10 70V26C10 17.5 17.5 10 26 10H70" opacity=".45" />
        <path d="M2 54 13 49 2 45" />
        <path d="M54 2 49 13 45 2" />
        <path d="M20 2C18 12 12 18 2 20" />
        <path d="M8 4 14 8.5 8 13 3 8.5Z" fill="url(#chrome)" />
        <path d="M2 36 8 34 2 32M36 2 34 8 32 2" opacity=".7" />
      </g>
    </svg>
  );
}

export function CornerFrame({ children, className = "", size = 44 }) {
  const c = "corner-pulse absolute pointer-events-none";
  return (
    <div className={`relative ${className}`}>
      <SigilCorner size={size} className={`${c} left-0 top-0`} />
      <SigilCorner size={size} className={`${c} right-0 top-0 rotate-90`} />
      <SigilCorner size={size} className={`${c} bottom-0 right-0 rotate-180`} />
      <SigilCorner size={size} className={`${c} bottom-0 left-0 -rotate-90`} />
      {children}
    </div>
  );
}

// --------------------------------------------------------------- dividers ----
const HALF = (
  <g stroke="url(#chrome)" strokeWidth="1.1" strokeLinejoin="miter" fill="none">
    <path d="M0 12H138" opacity=".55" />
    <path d="M138 12C144 4 156 4 168 12 156 20 144 20 138 12Z" />
    <path d="M168 12 180 6.5 177.5 12 180 17.5Z" fill="url(#chrome)" />
    <path d="M110 12 118 8 116 12 118 16Z" />
    <path d="M180 12H189" />
  </g>
);

export function SigilDivider({ className = "" }) {
  return (
    <svg viewBox="0 0 400 24" preserveAspectRatio="xMidYMid meet" className={`h-5 w-full ${className}`} aria-hidden="true">
      {HALF}
      <g transform="translate(400 0) scale(-1 1)">{HALF}</g>
      <path d="M200 3 209 12 200 21 191 12Z" stroke="url(#chrome)" strokeWidth="1.2" fill="none" />
      <path d="M200 8.2 203.8 12 200 15.8 196.2 12Z" fill="url(#chrome)" />
    </svg>
  );
}

// --------------------------------------------------------------- spinner ----
export function starPath(n, rt, rv) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const r = i % 2 === 0 ? rt : rv;
    pts.push(`${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}
const STAR_OUT = starPath(8, 44, 15);
const STAR_IN = starPath(4, 24, 8);

export function SigilSpinner({ size = 48, className = "" }) {
  return (
    <svg width={size} height={size} viewBox="-50 -50 100 100" className={className} role="status" aria-label="loading">
      <g className="animate-spin-slow" style={{ transformOrigin: "0 0", animationDuration: "5s" }}>
        <path d={STAR_OUT} fill="none" stroke="url(#chrome)" strokeWidth="1.6" strokeLinejoin="miter" />
      </g>
      <g className="animate-spin-rev" style={{ transformOrigin: "0 0", animationDuration: "3.5s" }}>
        <path d={STAR_IN} fill="url(#chrome)" opacity=".9" />
      </g>
      <circle r="47" fill="none" stroke="url(#chrome)" strokeWidth=".6" strokeDasharray="2 5" opacity=".6" />
    </svg>
  );
}

// -------------------------------------------------- active-track indicator ----
export function ActiveSigil({ playing = true, size = 18 }) {
  const bar = (x, delay, h) => (
    <path
      key={x}
      className="eq-bar"
      d={`M${x} 16 ${x + 2} ${16 - h} ${x + 4} 16Z`}
      fill="url(#blood)"
      style={{ animationDelay: `${delay}s`, animationPlayState: playing ? "running" : "paused" }}
    />
  );
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden="true">
      {bar(1, 0, 13)}
      {bar(7, 0.25, 15)}
      {bar(13, 0.5, 11)}
    </svg>
  );
}

// ---------------------------------------------------------------- heart ------
export function HeartSigil({ filled = false, size = 20, className = "" }) {
  const [k, setK] = useState(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (filled) setK((n) => n + 1); // seal burst only when it becomes liked
  }, [filled]);
  const paint = filled ? "url(#blood)" : "currentColor";
  return (
    <span className="relative inline-flex">
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        className={className}
        animate={{ scale: filled ? [1, 1.4, 1] : 1 }}
        transition={{ duration: 0.35 }}
        style={filled ? { filter: "drop-shadow(0 0 5px rgb(var(--accent) / .8))" } : undefined}
      >
        <path
          d="M12 21.5C5 15.5 2.5 11.5 4.6 7.6 6.6 4.2 10.4 4.8 12 8c1.6-3.2 5.4-3.8 7.4-.4 2.1 3.9-.4 7.9-7.4 13.9Z"
          fill={filled ? "url(#blood)" : "none"}
          stroke={paint}
          strokeWidth="1.5"
          strokeLinejoin="miter"
        />
        <path
          d="M12 8V2.5M4.6 7.6 1.5 5.5 3.6 9M19.4 7.6l3.1-2.1L20.4 9"
          fill="none"
          stroke={paint}
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="miter"
        />
      </motion.svg>
      {k > 0 && (
        <span key={k} className="burst pointer-events-none absolute inset-0" aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => (
            <i key={i} style={{ "--a": `${i * 45}deg` }} />
          ))}
        </span>
      )}
    </span>
  );
}

// ------------------------------------------------------------- logo mark ----
// Small living sigil used beside the wordmark: counter-rotating stars around an accent core.
export function SigilMark({ size = 34 }) {
  return (
    <svg width={size} height={size} viewBox="-50 -50 100 100" aria-hidden="true" className="shrink-0">
      <g className="animate-spin-slow" style={{ transformOrigin: "0 0", animationDuration: "18s" }}>
        <path d={STAR_OUT} fill="none" stroke="url(#chrome)" strokeWidth="2.2" strokeLinejoin="miter" />
      </g>
      <g className="animate-spin-rev" style={{ transformOrigin: "0 0", animationDuration: "11s" }}>
        <path d={STAR_IN} fill="none" stroke="url(#blood)" strokeWidth="2.4" strokeLinejoin="miter" />
      </g>
      <path d="M0-9 6 0 0 9-6 0Z" fill="url(#blood)" style={{ filter: "drop-shadow(0 0 4px rgb(var(--accent)))" }} />
    </svg>
  );
}

// Intro: the sigil draws itself in. pathLength=1 lets one dash value fit every shape.
export function BootSigil({ size = 190 }) {
  const crown = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const b = ((i + 0.5) / 12) * Math.PI * 2 - Math.PI / 2;
    const c = ((i + 1) / 12) * Math.PI * 2 - Math.PI / 2;
    const p = (ang, r) => `${(Math.cos(ang) * r).toFixed(2)} ${(Math.sin(ang) * r).toFixed(2)}`;
    return `${i === 0 ? "M" : "L"}${p(a, 30)}L${p(b, 47)}L${p(c, 30)}`;
  }).join("") + "Z";
  return (
    <svg width={size} height={size} viewBox="-50 -50 100 100" className="draw" fill="none" aria-hidden="true">
      <circle r="48" pathLength="1" stroke="url(#chrome)" strokeWidth=".5" />
      <path d={crown} pathLength="1" stroke="url(#blood)" strokeWidth="1" strokeLinejoin="miter" />
      <path d={STAR_OUT} pathLength="1" stroke="url(#chrome)" strokeWidth="1.1" strokeLinejoin="miter" />
      <path d={STAR_IN} pathLength="1" stroke="url(#blood)" strokeWidth="1.1" strokeLinejoin="miter" />
    </svg>
  );
}

// ---------------------------------------------------- vinyl / rune album art --
export function VinylArt({ src, playing, size = 180 }) {
  const ticks = Array.from({ length: 36 }, (_, i) => {
    const a = (i / 36) * Math.PI * 2;
    const long = i % 3 === 0;
    const r0 = 47;
    const r1 = long ? 50 : 48.8;
    return `M${(Math.cos(a) * r0).toFixed(2)} ${(Math.sin(a) * r0).toFixed(2)}L${(Math.cos(a) * r1).toFixed(2)} ${(Math.sin(a) * r1).toFixed(2)}`;
  }).join("");
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <div
        className="absolute inset-[6%] overflow-hidden rounded-full border border-line animate-vinyl"
        style={{ animationPlayState: playing ? "running" : "paused", boxShadow: "0 0 40px rgba(232,236,242,.12)" }}
      >
        {src ? (
          <img src={src} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" draggable={false} />
        ) : (
          <div className="h-full w-full bg-glass" />
        )}
        <div className="absolute left-1/2 top-1/2 h-[16%] w-[16%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-line bg-obsidian" />
      </div>
      <svg viewBox="-50 -50 100 100" className="absolute inset-0 animate-spin-slow" style={{ animationPlayState: playing ? "running" : "paused" }}>
        <path d={ticks} stroke="url(#chrome)" strokeWidth=".5" fill="none" />
        <path d={starPath(12, 49.5, 46)} fill="none" stroke="url(#chrome)" strokeWidth=".5" />
      </svg>
    </div>
  );
}
