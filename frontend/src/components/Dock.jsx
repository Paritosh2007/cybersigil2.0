import { memo, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  usePlayer,
  toggle,
  next,
  prev,
  seek,
  setVolume,
  toggleMute,
  toggleShuffle,
  cycleRepeat,
  toggleQueue,
  setNowPlaying,
} from "../lib/player";
import { useLibrary } from "../lib/store";
import { fmtTime, seeded, likedHas } from "../lib/util";
import { beatTarget } from "../lib/fx";
import Art from "./Art";
import Magnetic from "./Magnetic";
import DownloadButton from "./DownloadButton";
import { HeartSigil, SigilSpinner } from "./Sigils";
import { Play, Pause, Next, Prev, Shuffle, Repeat, RepeatOne, Volume, Mute, QueueIcon, Expand } from "./Icons";

const BARS = 110;

// The waveform silhouette is drawn ONCE per track (memo) — a playback tick only moves a clip-path
// and a playhead, instead of re-rendering ~220 <rect>s four times a second.
const BarLayer = memo(function BarLayer({ bars, fill }) {
  return (
    <svg viewBox={`0 0 ${BARS * 4} 32`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
      <defs>
        <linearGradient id="barblood" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={BARS * 4} y2="0">
          <stop offset="0" style={{ stopColor: "rgb(var(--accent2))" }} />
          <stop offset="1" style={{ stopColor: "rgb(var(--accent))" }} />
        </linearGradient>
      </defs>
      {bars.map((h, i) => (
        <path key={i} d={`M${i * 4} 16L${i * 4 + 1.2} ${16 - (h * 30) / 2}L${i * 4 + 2.4} 16L${i * 4 + 1.2} ${16 + (h * 30) / 2}Z`} fill={fill} />
      ))}
    </svg>
  );
});

// Scrubbable pseudo-waveform. (The stream is never fully decoded, so the silhouette is a
// deterministic per-track shape; the fill is the real playback position.) Bars are thorns.
export function Progress() {
  const time = usePlayer((s) => s.time);
  const duration = usePlayer((s) => s.duration);
  const id = usePlayer((s) => s.current?.videoId);
  const [drag, setDrag] = useState(null);
  const ref = useRef(null);

  const bars = useMemo(() => {
    const rnd = seeded(id || "idle");
    return Array.from({ length: BARS }, (_, i) => {
      const env = 0.45 + 0.55 * Math.sin((Math.PI * (i + 3)) / (BARS + 6));
      return 0.18 + 0.82 * rnd() * env;
    });
  }, [id]);

  const ratioAt = (e) => {
    const r = ref.current.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  };
  const ratio = drag ?? (duration ? time / duration : 0);
  const enabled = duration > 0;

  return (
    <div className="flex w-full items-center gap-3">
      <span className="w-10 text-right font-mono text-[10px] text-chrome/55">{fmtTime(drag != null ? drag * duration : time)}</span>
      <div
        ref={ref}
        className={`group/seek relative h-8 flex-1 touch-none select-none ${enabled ? "cursor-pointer" : "opacity-50"}`}
        onPointerDown={(e) => {
          if (!enabled) return;
          ref.current.setPointerCapture(e.pointerId);
          setDrag(ratioAt(e));
        }}
        onPointerMove={(e) => drag != null && setDrag(ratioAt(e))}
        onPointerCancel={() => setDrag(null)}
        onPointerUp={(e) => {
          if (drag == null) return;
          seek(ratioAt(e) * duration);
          setDrag(null);
        }}
        role="slider"
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(time)}
      >
        <BarLayer bars={bars} fill="rgba(220,225,235,0.2)" />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - ratio * 100}% 0 0)` }}>
          <BarLayer bars={bars} fill="url(#barblood)" />
        </div>
        <div
          className="absolute -top-0.5 h-[calc(100%+4px)] w-px bg-white"
          style={{ left: `${ratio * 100}%`, boxShadow: "0 0 10px 1px rgb(var(--accent)), 0 0 3px #fff" }}
        >
          <span className="absolute -top-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rotate-45 bg-white" />
        </div>
      </div>
      <span className="w-10 font-mono text-[10px] text-chrome/55">{fmtTime(duration)}</span>
    </div>
  );
}

export function Controls({ big = false }) {
  const playing = usePlayer((s) => s.playing);
  const loading = usePlayer((s) => s.loading);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const has = usePlayer((s) => !!s.current);
  const S = big ? 22 : 18;
  return (
    <div className="flex items-center gap-3">
      <Magnetic>
        <button className="btn-ghost" data-on={shuffle} onClick={toggleShuffle} title="Shuffle" aria-label="Shuffle">
          <Shuffle size={S - 2} />
        </button>
      </Magnetic>
      <Magnetic>
        <button className="btn-ghost" onClick={prev} disabled={!has} title="Previous" aria-label="Previous">
          <Prev size={S} />
        </button>
      </Magnetic>
      <Magnetic strength={0.4}>
        <button
          onClick={toggle}
          disabled={!has}
          aria-label={playing ? "Pause" : "Play"}
          className={`flex items-center justify-center rounded-full border border-accent/70 text-white transition hover:scale-105 disabled:opacity-40 ${
            big ? "h-16 w-16" : "h-12 w-12"
          }`}
          style={{
            background: "radial-gradient(circle at 30% 25%, rgba(255,255,255,.22), rgba(255,255,255,.04))",
            boxShadow: playing ? "0 0 28px rgb(var(--accent) / .55), inset 0 0 12px rgb(var(--accent) / .25)" : "none",
          }}
        >
          {loading ? <SigilSpinner size={big ? 30 : 24} /> : playing ? <Pause size={big ? 26 : 22} /> : <Play size={big ? 26 : 22} />}
        </button>
      </Magnetic>
      <Magnetic>
        <button className="btn-ghost" onClick={() => next()} disabled={!has} title="Next" aria-label="Next">
          <Next size={S} />
        </button>
      </Magnetic>
      <Magnetic>
        <button className="btn-ghost" data-on={repeat !== "off"} onClick={cycleRepeat} title={`Repeat: ${repeat}`} aria-label="Repeat">
          {repeat === "one" ? <RepeatOne size={S - 2} /> : <Repeat size={S - 2} />}
        </button>
      </Magnetic>
    </div>
  );
}

export default function Dock() {
  const current = usePlayer((s) => s.current);
  const error = usePlayer((s) => s.error);
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const queueOpen = usePlayer((s) => s.queueOpen);
  const radioLoading = usePlayer((s) => s.radioLoading);
  const liked = useLibrary((s) => (current ? likedHas(s.liked, current.videoId) : false));
  const toggleLike = useLibrary((s) => s.toggleLike);
  const artRef = useRef(null);
  useEffect(() => beatTarget(artRef.current, 0.07), [current?.videoId]);

  return (
    <motion.footer
      initial={{ y: 120, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: "spring", stiffness: 120, damping: 18, delay: 0.2 }}
      className="glass fixed inset-x-3 bottom-3 z-30 grid shadow-[0_-8px_40px_-12px_rgb(var(--accent)/0.35)] h-[92px] grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)] items-center gap-4 rounded-2xl px-5"
    >
      {/* now playing */}
      <div className="flex min-w-0 items-center gap-3">
        {current ? (
          <>
            <button onClick={() => setNowPlaying(true)} className="group relative shrink-0" aria-label="Open Now Playing">
              <div ref={artRef} className="rounded-lg">
                <Art src={current.thumbnail} className="h-14 w-14 rounded-lg border border-line" />
              </div>
              <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/55 opacity-0 transition group-hover:opacity-100">
                <Expand size={18} />
              </span>
            </button>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{current.title}</div>
              <div className="truncate font-mono text-[11px] text-chrome/50">{error || current.artist}</div>
            </div>
            <button onClick={() => toggleLike(current)} className="shrink-0 p-1" aria-label="Like">
              <HeartSigil filled={liked} size={20} />
            </button>
            <DownloadButton track={current} size={14} className="!p-1.5" />
          </>
        ) : (
          <div className="meta">Nothing sealed — choose a sound</div>
        )}
      </div>

      {/* transport */}
      <div className="flex flex-col items-center gap-0.5">
        <Controls />
        <Progress />
      </div>

      {/* volume + panels */}
      <div className="flex items-center justify-end gap-3">
        {radioLoading && <span className="meta hidden lg:inline">radio…</span>}
        <button className="btn-ghost" onClick={toggleMute} aria-label="Mute">
          {muted || volume === 0 ? <Mute size={18} /> : <Volume size={18} />}
        </button>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={muted ? 0 : volume}
          onChange={(e) => setVolume(parseFloat(e.target.value))}
          className="w-24"
          aria-label="Volume"
        />
        <button className="btn-ghost" data-on={queueOpen} onClick={toggleQueue} title="Queue" aria-label="Queue">
          <QueueIcon size={18} />
        </button>
      </div>
    </motion.footer>
  );
}
