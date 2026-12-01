import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { usePlayer, setNowPlaying } from "../lib/player";
import { useLibrary } from "../lib/store";
import { useUI } from "../lib/ui";
import { likedHas } from "../lib/util";
import { beatTarget } from "../lib/fx";
import { useOffline } from "../lib/offline";
import SigilVisualizer, { ThornSpectrum } from "./Visualizer";
import { Controls, Progress } from "./Dock";
import { CornerFrame, HeartSigil, VinylArt, starPath } from "./Sigils";
import AddToPlaylist from "./AddToPlaylist";
import DownloadButton from "./DownloadButton";
import { Close } from "./Icons";

const RING_A = starPath(16, 49, 44);
const RING_B = starPath(6, 49, 30);

// slow decorative orbit rings behind the visualiser (CSS rotation only — free)
function Orbits() {
  return (
    <>
      <svg viewBox="-50 -50 100 100" className="orbit-a pointer-events-none absolute inset-[-14%] opacity-60" fill="none" aria-hidden="true">
        <path d={RING_A} stroke="url(#blood)" strokeWidth=".25" />
        <circle r="49.6" stroke="url(#chrome)" strokeWidth=".15" strokeDasharray="0.6 1.8" />
      </svg>
      <svg viewBox="-50 -50 100 100" className="orbit-b pointer-events-none absolute inset-[-6%] opacity-50" fill="none" aria-hidden="true">
        <path d={RING_B} stroke="url(#chrome)" strokeWidth=".2" />
      </svg>
    </>
  );
}

export default function NowPlaying() {
  const open = usePlayer((s) => s.nowPlayingOpen);
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const liked = useLibrary((s) => (current ? likedHas(s.liked, current.videoId) : false));
  const toggleLike = useLibrary((s) => s.toggleLike);
  const go = useUI((s) => s.go);
  const art = useOffline((s) => (current ? s.artByThumb[current.thumbnail] : undefined)) || current?.thumbnail;
  const vinyl = useRef(null);
  useEffect(() => (open ? beatTarget(vinyl.current, 0.045) : undefined), [open, current?.videoId]);

  return (
    <AnimatePresence>
      {open && current && (
        <motion.div
          initial={{ opacity: 0, scale: 1.03 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.02 }}
          transition={{ duration: 0.28 }}
          className="fixed inset-0 z-40 overflow-hidden bg-obsidian"
        >
          {/* the track's own art, smeared into the dark (one static blurred layer = cheap) */}
          {art && (
            <img
              key={current.videoId}
              src={art}
              alt=""
              referrerPolicy="no-referrer"
              draggable={false}
              className="pointer-events-none absolute left-1/2 top-1/2 h-[120vmax] w-[120vmax] -translate-x-1/2 -translate-y-1/2 object-cover opacity-[0.22] blur-[70px]"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,transparent_30%,#050505_78%)]" />
          <ThornSpectrum className="absolute inset-x-0 bottom-0 h-28 opacity-90" />

          <CornerFrame className="h-full w-full p-6" size={72}>
            <button className="btn-ghost absolute right-8 top-8 z-10" onClick={() => setNowPlaying(false)} aria-label="Close">
              <Close size={18} />
            </button>
            <div className="relative mx-auto flex h-full max-w-3xl flex-col items-center justify-center gap-5 pb-4">
              <div className="relative w-[min(56vh,520px)]">
                <Orbits />
                <SigilVisualizer className="w-full" />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div ref={vinyl}>
                    <VinylArt src={art} playing={playing} size={Math.min(190, window.innerHeight * 0.2)} />
                  </div>
                </div>
              </div>
              <div className="text-center">
                <motion.h2
                  key={current.videoId}
                  initial={{ clipPath: "inset(0 100% 0 0)" }}
                  animate={{ clipPath: "inset(0 0% 0 0)" }}
                  transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                  className="px-2"
                >
                  <span
                    data-text={current.title}
                    className="glitch glitch-once chrome-text font-blackletter text-4xl leading-tight tracking-wide md:text-5xl"
                  >
                    {current.title}
                  </span>
                </motion.h2>
                <button
                  onClick={() => {
                    if (current.artists[0]?.id) {
                      setNowPlaying(false);
                      go("artist", current.artists[0].id);
                    }
                  }}
                  className="mt-1 text-base text-chrome/70 transition hover:text-accent"
                >
                  {current.artist}
                </button>
                <div className="meta mt-1">{[current.album, current.year].filter(Boolean).join(" · ")}</div>
              </div>
              <div className="w-full max-w-xl">
                <Progress />
              </div>
              <div className="flex items-center gap-4">
                <Controls big />
                <button onClick={() => toggleLike(current)} className="p-1" aria-label="Like">
                  <HeartSigil filled={liked} size={26} />
                </button>
                <AddToPlaylist track={current} size={18} />
                <DownloadButton track={current} size={18} />
              </div>
            </div>
          </CornerFrame>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
