import { useEffect, useRef, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { usePlayer, toggle, next, setNowPlaying } from "../../lib/player";
import { useUI } from "../../lib/ui";
import { useLibrary } from "../../lib/store";
import { useOffline } from "../../lib/offline";
import { likedHas } from "../../lib/util";
import { beatTarget } from "../../lib/fx";
import Art from "../Art";
import QueueDrawer from "../QueueDrawer";
import ConnectionPanel from "../ConnectionPanel";
import { HeartSigil, SigilMark, SigilSpinner } from "../Sigils";
import { HomeIcon, Search, Library, Download, Play, Pause, Next, Back, WifiOff } from "../Icons";
import TrackMenu from "./TrackMenu";
import MobileNowPlaying from "./MobileNowPlaying";

const TAB_H = 58; // px, excluding the system gesture bar

// Android back button / back-swipe: close the top-most layer first, then go back, then "press again to exit".
function closeTopLayer() {
  const ui = useUI.getState();
  const pl = usePlayer.getState();
  if (ui.connOpen) return ui.setConn(false), true;
  if (ui.menuTrack) return ui.setMenuTrack(null), true;
  if (pl.queueOpen) return usePlayer.setState({ queueOpen: false }), true;
  if (pl.nowPlayingOpen) return setNowPlaying(false), true;
  if (ui.stack.length) return ui.back(), true;
  return false;
}
function useBackButton() {
  useEffect(() => {
    let timer = null;
    const arm = () => history.pushState({ cs: 1 }, "");
    arm();
    const onPop = () => {
      if (closeTopLayer()) return arm();
      useUI.getState().toast("Press back again to exit");
      timer = setTimeout(arm, 1800); // second press inside this window has nothing left to pop -> app exits
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      clearTimeout(timer);
    };
  }, []);
}

function MiniPlayer() {
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const loading = usePlayer((s) => s.loading);
  const error = usePlayer((s) => s.error);
  const ratio = usePlayer((s) => (s.duration ? Math.min(1, s.time / s.duration) : 0));
  const liked = useLibrary((s) => (current ? likedHas(s.liked, current.videoId) : false));
  const toggleLike = useLibrary((s) => s.toggleLike);
  const artRef = useRef(null);
  useEffect(() => (artRef.current ? beatTarget(artRef.current, 0.06) : undefined), [current?.videoId]);
  if (!current) return null;
  const stop = (fn) => (e) => {
    e.stopPropagation();
    fn();
  };
  return (
    <motion.div
      initial={{ y: 40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      onClick={() => setNowPlaying(true)}
      className="glass fixed inset-x-2 z-30 overflow-hidden rounded-2xl shadow-[0_-6px_30px_-10px_rgb(var(--accent)/0.5)]"
      style={{ bottom: `calc(${TAB_H}px + env(safe-area-inset-bottom) + 8px)` }}
    >
      <div className="absolute left-0 top-0 h-[2px] w-full bg-white/10">
        <div className="h-full" style={{ width: `${ratio * 100}%`, background: "linear-gradient(90deg, rgb(var(--accent2)), rgb(var(--accent)))" }} />
      </div>
      <div className="flex items-center gap-3 p-2 pr-2">
        <div ref={artRef} className="shrink-0 rounded-lg">
          <Art src={current.thumbnail} className="h-12 w-12 rounded-lg border border-line" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold">{current.title}</div>
          <div className={`truncate font-mono text-[11px] ${error ? "text-red-300" : "text-chrome/50"}`}>{error || current.artist}</div>
        </div>
        <button onClick={stop(() => toggleLike(current))} className="p-2" aria-label="Like">
          <HeartSigil filled={liked} size={20} />
        </button>
        <button
          onClick={stop(toggle)}
          aria-label={playing ? "Pause" : "Play"}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-accent/70"
          style={{ boxShadow: playing ? "0 0 18px rgb(var(--accent) / .5)" : "none", background: "radial-gradient(circle at 30% 25%, rgba(255,255,255,.2), rgba(255,255,255,.03))" }}
        >
          {loading ? <SigilSpinner size={22} /> : playing ? <Pause size={20} /> : <Play size={20} />}
        </button>
        <button onClick={stop(() => next())} className="p-2" aria-label="Next">
          <Next size={20} />
        </button>
      </div>
    </motion.div>
  );
}

function TabBar() {
  const view = useUI((s) => s.view);
  const root = useUI((s) => (s.stack[0] || s.view).name);
  const tab = useUI((s) => s.tab);
  const saved = useOffline((s) => Object.keys(s.items).length);
  const active =
    view.name === "downloads" && !useUI.getState().stack.length
      ? "downloads"
      : root === "search" ? "search" : root === "downloads" ? "downloads" : ["library", "liked", "playlist"].includes(root) ? "library" : "home";
  const tabs = [
    { id: "home", label: "Sanctum", icon: HomeIcon },
    { id: "search", label: "Search", icon: Search },
    { id: "library", label: "Library", icon: Library },
    { id: "downloads", label: "Vault", icon: Download, badge: saved },
  ];
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-[#070708]"
      style={{ paddingBottom: "env(safe-area-inset-bottom)", height: `calc(${TAB_H}px + env(safe-area-inset-bottom))` }}
    >
      {tabs.map(({ id, label, icon: Icon, badge }) => {
        const on = active === id;
        return (
          <button key={id} onClick={() => tab(id)} className="relative flex flex-1 flex-col items-center justify-center gap-1" aria-label={label}>
            {on && <span className="absolute top-0 h-[2px] w-10 rounded-full" style={{ background: "rgb(var(--accent))", boxShadow: "0 0 12px rgb(var(--accent))" }} />}
            <span className={`relative ${on ? "text-white" : "text-chrome/45"}`} style={on ? { filter: "drop-shadow(0 0 6px rgb(var(--accent)))" } : undefined}>
              <Icon size={22} />
              {badge > 0 && (
                <span className="absolute -right-3 -top-1.5 min-w-[16px] rounded-full bg-accent px-1 text-center font-mono text-[9px] font-bold leading-4 text-black">{badge}</span>
              )}
            </span>
            <span className={`font-mono text-[9px] uppercase tracking-[0.14em] ${on ? "text-white" : "text-chrome/40"}`}>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export default function MobileShell({ children }) {
  useBackButton();
  const hasCurrent = usePlayer((s) => !!s.current);
  const canGoBack = useUI((s) => s.stack.length > 0);
  const back = useUI((s) => s.back);
  const online = useOffline((s) => s.online);
  const toastMsg = useUI((s) => s.toastMsg);
  const scroller = useRef(null);
  const viewKey = useUI((s) => `${s.view.name}:${s.view.id ?? ""}`);
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [viewKey]);

  return (
    <>
      <ConnectionPanel />
      <header className="relative z-[2] flex shrink-0 items-center gap-3 px-4 pb-1" style={{ paddingTop: "calc(env(safe-area-inset-top) + 10px)" }}>
        {canGoBack ? (
          <button onClick={back} className="btn-ghost !p-2.5" aria-label="Back">
            <Back size={18} />
          </button>
        ) : (
          <SigilMark size={34} />
        )}
        <div data-text="CYBERSIGIL" className="glitch chrome-text font-blackletter text-[26px] leading-none tracking-[0.1em]">
          CYBERSIGIL
        </div>
        {!online && (
          <span className="ml-auto flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-accent">
            <WifiOff size={12} /> Offline
          </span>
        )}
      </header>
      <main
        ref={scroller}
        className="relative z-[1] min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 pt-3"
        style={{ paddingBottom: `calc(${TAB_H + (hasCurrent ? 84 : 20)}px + env(safe-area-inset-bottom))` }}
      >
        {children}
      </main>
      <MiniPlayer />
      <TabBar />
      <MobileNowPlaying />
      <QueueDrawer />
      <TrackMenu />
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            key={toastMsg.k}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="glass pointer-events-none fixed left-1/2 z-[95] -translate-x-1/2 whitespace-nowrap rounded-full border-accent/50 px-5 py-2.5 font-mono text-[11px] uppercase tracking-widest shadow-[0_0_24px_-6px_rgb(var(--accent))]"
            style={{ bottom: `calc(${TAB_H + (hasCurrent ? 84 : 12)}px + env(safe-area-inset-bottom) + 12px)` }}
          >
            {toastMsg.m}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
