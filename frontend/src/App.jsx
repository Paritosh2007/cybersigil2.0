import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { initPlayer, toggle, next, prev, seek } from "./lib/player";
import { usePlayer } from "./lib/player";
import { getAudio } from "./lib/audio";
import { useUI } from "./lib/ui";
import { SigilDefs, BootSigil } from "./components/Sigils";
import { startFX, bindPlaying, applyAccent, cycleFx, getFx } from "./lib/fx";
import Sidebar from "./components/Sidebar";
import Dock from "./components/Dock";
import QueueDrawer from "./components/QueueDrawer";
import NowPlaying from "./components/NowPlaying";
import Home from "./views/Home";
import Search from "./views/Search";
import Liked from "./views/Liked";
import PlaylistView from "./views/PlaylistView";
import Detail from "./views/Detail";
import Downloads from "./views/Downloads";
import LibraryView from "./views/Library";
import MobileShell from "./components/mobile/MobileShell";
import { useIsMobile } from "./lib/mobile";
import ConnectionPanel from "./components/ConnectionPanel";
import { initOffline } from "./lib/offline";
import { usesLocalEngine, apiBase } from "./lib/server";
import { Back } from "./components/Icons";

// One orchestrated moment: the sigil draws itself in, the wordmark tears in, then it lifts away.
// The app is already mounted underneath, so this never delays anything; click to skip.
// While the Android app's built-in engine is still starting, the intro stays up and says so.
function useEngine() {
  const [st, setSt] = useState({ ready: !usesLocalEngine(), error: null });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!usesLocalEngine()) return undefined;
    let stop = false;
    const t0 = Date.now();
    setSt({ ready: false, error: null });
    (async () => {
      while (!stop) {
        try {
          const r = await fetch(`${apiBase()}/api/health`, { signal: AbortSignal.timeout(2500) });
          const h = await r.json();
          if (h.error) return setSt({ ready: false, error: h.error });
          if (h.ready) return setSt({ ready: true, error: null });
        } catch {
          /* engine socket not open yet */
        }
        if (Date.now() - t0 > 60000) return setSt({ ready: false, error: "The built-in engine did not start." });
        await new Promise((res) => setTimeout(res, 350));
      }
      return undefined;
    })();
    return () => {
      stop = true;
    };
  }, [nonce]);
  return { ...st, retry: () => setNonce((n) => n + 1) };
}

function Boot({ engine }) {
  const [show, setShow] = useState(() => getFx() > 0 || !engine.ready);
  const [minDone, setMinDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setMinDone(true), 1500);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (minDone && engine.ready) setShow(false);
  }, [minDone, engine.ready]);
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="boot"
          onClick={() => engine.ready && setShow(false)}
          exit={{ opacity: 0, scale: 1.12 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[120] flex cursor-pointer flex-col items-center justify-center gap-6 bg-obsidian"
        >
          <BootSigil size={200} />
          <div
            data-text="CYBERSIGIL"
            className="glitch glitch-once chrome-text font-blackletter text-5xl tracking-[0.2em]"
            style={{ "--gd": "0.9s" }}
          >
            CYBERSIGIL
          </div>
          {engine.error ? (
            <div className="max-w-xs px-6 text-center">
              <div className="text-sm text-red-300">{engine.error}</div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  engine.retry();
                }}
                className="btn-outline mt-4"
              >
                Try again
              </button>
            </div>
          ) : (
            !engine.ready && <div className="meta animate-pulse">Starting the engine…</div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// full-screen effects canvas: embers, cursor sparks, click bursts, beat edge-glow
function FXLayer() {
  const ref = useRef(null);
  useEffect(() => startFX(ref.current), []);
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-[90]" aria-hidden="true" />;
}

function CurrentView({ view }) {
  switch (view.name) {
    case "search":
      return <Search />;
    case "liked":
      return <Liked />;
    case "downloads":
      return <Downloads />;
    case "library":
      return <LibraryView />;
    case "playlist":
      return <PlaylistView id={view.id} />;
    case "album":
      return <Detail kind="album" id={view.id} />;
    case "artist":
      return <Detail kind="artist" id={view.id} />;
    default:
      return <Home />;
  }
}

export default function App() {
  const view = useUI((s) => s.view);
  const canGoBack = useUI((s) => s.stack.length > 0);
  const back = useUI((s) => s.back);
  const toastMsg = useUI((s) => s.toastMsg);

  const currentTrack = usePlayer((s) => s.current);
  useEffect(() => {
    applyAccent(currentTrack);
  }, [currentTrack?.videoId]);

  const engine = useEngine();
  useEffect(() => {
    if (engine.ready) initOffline();
  }, [engine.ready]);

  useEffect(() => {
    bindPlaying(() => usePlayer.getState().playing);
    initPlayer();
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "Space") {
        e.preventDefault();
        toggle();
      } else if (e.code === "ArrowRight") {
        e.shiftKey ? next() : seek(getAudio().currentTime + 5);
      } else if (e.code === "ArrowLeft") {
        e.shiftKey ? prev() : seek(getAudio().currentTime - 5);
      } else if (e.code === "KeyF") {
        cycleFx();
      } else if (e.code === "Escape") {
        usePlayer.setState({ nowPlayingOpen: false });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const mobile = useIsMobile();
  if (mobile) {
    // Android app / narrow window: bottom tabs + mini player + full-screen player (see components/mobile)
    return (
      <div className="noise relative flex h-full flex-col">
        <SigilDefs />
        <FXLayer />
        <Boot engine={engine} />
        <MobileShell>
          <motion.div
            key={`${view.name}:${view.id ?? ""}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            {engine.ready ? <CurrentView view={view} /> : null}
          </motion.div>
        </MobileShell>
      </div>
    );
  }

  return (
    <div className="noise relative flex h-full">
      <SigilDefs />
      <FXLayer />
      <Boot engine={engine} />
      <Sidebar />
      <ConnectionPanel />
      <main className="relative z-[1] min-w-0 flex-1 overflow-y-auto px-8 pb-[130px] pt-6">
        {canGoBack && (
          <button onClick={back} className="btn-ghost mb-4" aria-label="Back">
            <Back size={16} />
          </button>
        )}
        <motion.div
          key={`${view.name}:${view.id ?? ""}`}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          <CurrentView view={view} />
        </motion.div>
      </main>
      <QueueDrawer />
      <NowPlaying />
      <Dock />
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            key={toastMsg.k}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="glass fixed bottom-[120px] left-1/2 z-[80] -translate-x-1/2 rounded-full border-accent/50 px-5 py-2 max-md:bottom-[160px] font-mono text-[11px] uppercase tracking-widest shadow-[0_0_24px_-6px_rgb(var(--accent))]"
          >
            {toastMsg.m}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
