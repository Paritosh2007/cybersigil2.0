import { useState, useSyncExternalStore } from "react";
import { motion } from "framer-motion";
import { useLibrary } from "../lib/store";
import { useUI } from "../lib/ui";
import Magnetic from "./Magnetic";
import { HeartSigil, SigilDivider, SigilMark } from "./Sigils";
import { getFx, subscribeFx, cycleFx, FX_LABEL } from "../lib/fx";
import { HomeIcon, Search, Plus, Disc, Download, WifiOff, Server } from "./Icons";
import { useOffline } from "../lib/offline";
import { isNative, apiBase } from "../lib/server";

function Item({ icon, label, active, onClick, count }) {
  return (
    <Magnetic className="flex w-full" strength={0.12}>
      <button
        onClick={onClick}
        className={`relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition ${
          active ? "text-white" : "text-chrome/60 hover:text-white"
        }`}
      >
        {active && (
          <motion.span
            layoutId="nav-active"
            className="glass absolute inset-0 rounded-lg shadow-[inset_2px_0_0_rgb(var(--accent)),0_0_18px_-6px_rgb(var(--accent))]"
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
          />
        )}
        <span className="relative">{icon}</span>
        <span className="relative flex-1 truncate text-sm font-semibold tracking-wide">{label}</span>
        {count != null && <span className="relative font-mono text-[10px] text-chrome/40">{count}</span>}
      </button>
    </Magnetic>
  );
}

function FxToggle() {
  const lvl = useSyncExternalStore(subscribeFx, getFx);
  return (
    <button
      onClick={cycleFx}
      title="Visual effects: max / low / off (F). Lower it if the app ever feels heavy."
      className="absolute bottom-[112px] left-6 z-10 inline-flex items-center gap-2 rounded-full border border-line bg-obsidian/80 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-chrome/55 transition hover:border-accent/60 hover:text-white"
    >
      <span className="h-1.5 w-1.5 rotate-45" style={{ background: lvl ? "rgb(var(--accent))" : "rgba(220,225,235,.3)", boxShadow: lvl ? "0 0 8px rgb(var(--accent))" : "none" }} />
      fx {FX_LABEL[lvl]}
    </button>
  );
}

export default function Sidebar() {
  const view = useUI((s) => s.view);
  const go = useUI((s) => s.go);
  const playlists = useLibrary((s) => s.playlists);
  const likedCount = useLibrary((s) => s.liked.length);
  const savedCount = useOffline((s) => Object.keys(s.items).length);
  const online = useOffline((s) => s.online);
  const setConn = useUI((s) => s.setConn);
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");

  const submit = (e) => {
    e.preventDefault();
    const id = createPlaylist(name);
    setName("");
    setAdding(false);
    go("playlist", id);
  };

  return (
    <aside className="relative z-[1] flex h-full w-[264px] shrink-0 flex-col gap-2 p-4 pb-0">
      <div className="flex items-center gap-3 px-2 pb-1 pt-2">
        <SigilMark size={38} />
        <div>
          <div data-text="CYBERSIGIL" className="glitch chrome-text cursor-default font-blackletter text-[26px] leading-none tracking-[0.12em]">
            CYBERSIGIL
          </div>
          <div className="meta mt-1.5">ad-free · endless</div>
        </div>
      </div>
      <SigilDivider className="opacity-80" />

      <nav className="mt-1 space-y-1">
        <Item icon={<HomeIcon size={18} />} label="Sanctum" active={view.name === "home"} onClick={() => go("home")} />
        <Item icon={<Search size={18} />} label="Search" active={view.name === "search"} onClick={() => go("search")} />
        <Item
          icon={<HeartSigil size={18} />}
          label="Liked Sigils"
          count={likedCount}
          active={view.name === "liked"}
          onClick={() => go("liked")}
        />
        <Item
          icon={<Download size={18} />}
          label="Offline Vault"
          count={savedCount}
          active={view.name === "downloads"}
          onClick={() => go("downloads")}
        />
      </nav>
      {!online && (
        <div className="mx-1 flex items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.16em] text-accent">
          <WifiOff size={14} /> Offline — saved sounds only
        </div>
      )}

      <div className="mt-4 flex items-center justify-between px-3">
        <span className="meta">Playlists</span>
        <button className="btn-ghost !p-1" onClick={() => setAdding(!adding)} aria-label="New playlist">
          <Plus size={14} />
        </button>
      </div>
      {adding && (
        <form onSubmit={submit} className="px-2">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => !name && setAdding(false)}
            placeholder="Name your playlist…"
            className="w-full rounded-lg border border-line bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-chrome/30 focus:border-chrome/60"
          />
        </form>
      )}
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pb-[120px]">
        {playlists.length === 0 && !adding && <div className="px-3 py-2 text-xs text-chrome/35">No playlists yet.</div>}
        {playlists.map((p) => (
          <Item
            key={p.id}
            icon={<Disc size={18} />}
            label={p.name}
            count={p.tracks.length}
            active={view.name === "playlist" && view.id === p.id}
            onClick={() => go("playlist", p.id)}
          />
        ))}
      </div>
      <FxToggle />
      {(isNative() || apiBase()) && (
        <button
          onClick={() => setConn(true)}
          className="absolute bottom-[112px] right-4 z-10 btn-ghost !p-2"
          title="Server connection"
          aria-label="Server connection"
        >
          <Server size={14} />
        </button>
      )}
    </aside>
  );
}
