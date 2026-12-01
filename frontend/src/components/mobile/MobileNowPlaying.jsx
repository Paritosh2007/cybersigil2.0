import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { usePlayer, setNowPlaying, toggle, next, prev, toggleShuffle, cycleRepeat, toggleQueue } from "../../lib/player";
import { useLibrary } from "../../lib/store";
import { useUI } from "../../lib/ui";
import { useOffline } from "../../lib/offline";
import { likedHas } from "../../lib/util";
import { beatTarget } from "../../lib/fx";
import SigilVisualizer, { ThornSpectrum } from "../Visualizer";
import { Progress } from "../Dock";
import { HeartSigil, VinylArt, SigilSpinner } from "../Sigils";
import DownloadButton from "../DownloadButton";
import { ChevronDown, Play, Pause, Next, Prev, Shuffle, Repeat, RepeatOne, QueueIcon, Dots } from "../Icons";

// Full-screen player for phones: big touch targets, art + sigil sized to the screen.
export default function MobileNowPlaying() {
  const open = usePlayer((s) => s.nowPlayingOpen);
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const loading = usePlayer((s) => s.loading);
  const error = usePlayer((s) => s.error);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const queueLen = usePlayer((s) => s.queue.length);
  const liked = useLibrary((s) => (current ? likedHas(s.liked, current.videoId) : false));
  const toggleLike = useLibrary((s) => s.toggleLike);
  const setMenu = useUI((s) => s.setMenuTrack);
  const go = useUI((s) => s.go);
  const art = useOffline((s) => (current ? s.artByThumb[current.thumbnail] : undefined)) || current?.thumbnail;
  const vinyl = useRef(null);
  useEffect(() => (open && vinyl.current ? beatTarget(vinyl.current, 0.04) : undefined), [open, current?.videoId]);

  return (
    <AnimatePresence>
      {open && current && (
        <motion.div
          initial={{ y: "100%" }}
          animate={{ y: 0 }}
          exit={{ y: "100%" }}
          transition={{ type: "spring", stiffness: 260, damping: 32 }}
          className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-obsidian"
          style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          {art && (
            <img
              key={current.videoId}
              src={art}
              alt=""
              referrerPolicy="no-referrer"
              draggable={false}
              className="pointer-events-none absolute left-1/2 top-[30%] h-[130vw] w-[130vw] -translate-x-1/2 -translate-y-1/2 object-cover opacity-[0.22] blur-[26px]"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,transparent_25%,#050505_80%)]" />
          <ThornSpectrum className="absolute inset-x-0 bottom-0 h-24 opacity-70" />

          <div className="relative z-[1] flex items-center justify-between px-4 pb-1 pt-3">
            <button onClick={() => setNowPlaying(false)} className="btn-ghost !p-2.5" aria-label="Close player">
              <ChevronDown size={22} />
            </button>
            <div className="meta">Now playing</div>
            <button onClick={() => setMenu({ track: current })} className="btn-ghost !p-2.5" aria-label="More options">
              <Dots size={20} />
            </button>
          </div>

          <div className="relative z-[1] flex min-h-0 flex-1 flex-col items-center justify-evenly px-5 pb-3">
            <div className="relative" style={{ width: "min(80vw, 40vh)" }}>
              <SigilVisualizer className="w-full" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div ref={vinyl}>
                  <VinylArt src={art} playing={playing} size={Math.round(Math.min(window.innerWidth * 0.8, window.innerHeight * 0.4) * 0.36)} />
                </div>
              </div>
            </div>

            <div className="w-full text-center">
              <motion.div key={current.videoId} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                <span
                  data-text={current.title}
                  className="glitch glitch-once chrome-text line-clamp-2 font-blackletter text-[30px] leading-[1.1] tracking-wide"
                >
                  {current.title}
                </span>
              </motion.div>
              <button
                onClick={() => {
                  if (current.artists?.[0]?.id) {
                    setNowPlaying(false);
                    go("artist", current.artists[0].id);
                  }
                }}
                className="mt-1 max-w-full truncate text-[15px] text-chrome/70"
              >
                {error ? <span className="text-red-300">{error}</span> : current.artist}
              </button>
            </div>

            <div className="w-full">
              <Progress />
            </div>

            <div className="flex w-full items-center justify-between px-1">
              <button onClick={toggleShuffle} className="btn-ghost !p-3" data-on={shuffle} aria-label="Shuffle">
                <Shuffle size={20} />
              </button>
              <button onClick={prev} className="p-3" aria-label="Previous">
                <Prev size={30} />
              </button>
              <button
                onClick={toggle}
                aria-label={playing ? "Pause" : "Play"}
                className="flex h-[72px] w-[72px] items-center justify-center rounded-full border border-accent/70"
                style={{
                  background: "radial-gradient(circle at 30% 25%, rgba(255,255,255,.24), rgba(255,255,255,.04))",
                  boxShadow: playing ? "0 0 34px rgb(var(--accent) / .6), inset 0 0 14px rgb(var(--accent) / .3)" : "none",
                }}
              >
                {loading ? <SigilSpinner size={34} /> : playing ? <Pause size={32} /> : <Play size={32} />}
              </button>
              <button onClick={() => next()} className="p-3" aria-label="Next">
                <Next size={30} />
              </button>
              <button onClick={cycleRepeat} className="btn-ghost !p-3" data-on={repeat !== "off"} aria-label="Repeat">
                {repeat === "one" ? <RepeatOne size={20} /> : <Repeat size={20} />}
              </button>
            </div>

            <div className="flex w-full items-center justify-center gap-5">
              <button onClick={() => toggleLike(current)} className="p-2" aria-label="Like">
                <HeartSigil filled={liked} size={28} />
              </button>
              <DownloadButton track={current} size={20} className="!p-3" />
              <button onClick={toggleQueue} className="btn-ghost relative !p-3" aria-label="Queue">
                <QueueIcon size={20} />
                {queueLen > 1 && (
                  <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-accent px-1 text-center font-mono text-[9px] font-bold leading-4 text-black">{queueLen}</span>
                )}
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
