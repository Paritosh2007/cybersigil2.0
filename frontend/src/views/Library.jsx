import { useState, useSyncExternalStore } from "react";
import { useLibrary } from "../lib/store";
import { useUI } from "../lib/ui";
import { getFx, subscribeFx, cycleFx, FX_LABEL } from "../lib/fx";
import { isNative, getServer } from "../lib/server";
import Art from "../components/Art";
import { HeartSigil, SigilDivider } from "../components/Sigils";
import { Plus, Disc, Server } from "../components/Icons";
import { Reveal } from "../components/TrackRow";

function Row({ left, title, sub, onClick, right }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-xl px-0 py-2.5 text-left active:bg-white/10">
      <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-glass">{left}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold">{title}</div>
        <div className="meta mt-0.5 truncate">{sub}</div>
      </div>
      {right}
    </button>
  );
}

// Phone-only page: Liked Sigils, playlists, and the app's settings.
export default function LibraryView() {
  const playlists = useLibrary((s) => s.playlists);
  const likedCount = useLibrary((s) => s.liked.length);
  const create = useLibrary((s) => s.createPlaylist);
  const go = useUI((s) => s.go);
  const setConn = useUI((s) => s.setConn);
  const toast = useUI((s) => s.toast);
  const fx = useSyncExternalStore(subscribeFx, getFx);
  const [name, setName] = useState("");
  const remote = isNative();

  const submit = (e) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    create(n);
    setName("");
    toast(`Created ${n}`);
  };

  return (
    <div>
      <h1 className="chrome-text font-display text-3xl font-black tracking-wide">Library</h1>
      <SigilDivider className="my-3 opacity-70" />

      <Row left={<HeartSigil filled size={26} />} title="Liked Sigils" sub={`${likedCount} sealed`} onClick={() => go("liked")} />

      <div className="meta mb-1 mt-5 flex items-center justify-between px-0">
        <span>Playlists</span>
        <span>{playlists.length}</span>
      </div>
      <form onSubmit={submit} className="mb-2 flex gap-2 px-0">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New playlist…"
          className="min-w-0 flex-1 rounded-lg border border-line bg-white/5 px-3 py-2.5 text-[15px] outline-none focus:border-accent/70"
        />
        <button className="btn-ghost !px-3.5" disabled={!name.trim()} aria-label="Create playlist">
          <Plus size={20} />
        </button>
      </form>
      {playlists.length === 0 && <div className="meta px-0 py-6">No playlists yet — name one above.</div>}
      {playlists.map((p, i) => (
        <Reveal key={p.id} i={i}>
          <Row
            left={p.tracks[0] ? <Art src={p.tracks[0].thumbnail} className="h-full w-full" /> : <Disc size={22} className="text-chrome/40" />}
            title={p.name}
            sub={`${p.tracks.length} track${p.tracks.length === 1 ? "" : "s"}`}
            onClick={() => go("playlist", p.id)}
          />
        </Reveal>
      ))}

      <div className="meta mb-1 mt-7 px-0">Settings</div>
      <div className="glass-solid overflow-hidden rounded-xl">
        <button onClick={cycleFx} className="flex w-full items-center justify-between px-4 py-3.5 text-left active:bg-white/10">
          <div>
            <div className="text-[15px] font-semibold">Visual effects</div>
            <div className="meta mt-0.5">Lower this if the app feels heavy or drains battery</div>
          </div>
          <span className="rounded-full border border-accent/50 px-3 py-1 font-mono text-[11px] uppercase tracking-widest text-accent">{FX_LABEL[fx]}</span>
        </button>
        {remote && (
          <button onClick={() => setConn(true)} className="flex w-full items-center justify-between border-t border-line px-4 py-3.5 text-left active:bg-white/10">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[15px] font-semibold">
                <Server size={16} /> Advanced: use another server
              </div>
              <div className="meta mt-0.5 truncate">{getServer().url || "Not needed — the app has its own engine"}</div>
            </div>
            <span className="meta">Change</span>
          </button>
        )}
      </div>
    </div>
  );
}
