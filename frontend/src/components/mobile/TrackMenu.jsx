import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useUI } from "../../lib/ui";
import { useLibrary } from "../../lib/store";
import { useOffline, downloadTrack, removeTrack } from "../../lib/offline";
import { enqueue } from "../../lib/player";
import { likedHas } from "../../lib/util";
import Art from "../Art";
import { Plus, PlayNext, Download, Check, Trash, QueueIcon, Disc } from "../Icons";
import { HeartSigil } from "../Sigils";

function Row({ icon, label, onClick, danger = false, sub }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-4 rounded-xl px-3 py-3.5 text-left active:bg-white/10 ${danger ? "text-red-300" : ""}`}>
      <span className="flex h-6 w-6 shrink-0 items-center justify-center text-chrome/70">{icon}</span>
      <span className="flex-1 text-[15px] font-semibold">{label}</span>
      {sub && <span className="font-mono text-[10px] uppercase tracking-widest text-chrome/40">{sub}</span>}
    </button>
  );
}

// Phone replacement for the hover buttons: everything a track can do, in one bottom sheet.
export default function TrackMenu() {
  const sel = useUI((s) => s.menuTrack);
  const setMenu = useUI((s) => s.setMenuTrack);
  const go = useUI((s) => s.go);
  const toast = useUI((s) => s.toast);
  const playlists = useLibrary((s) => s.playlists);
  const liked = useLibrary((s) => (sel ? likedHas(s.liked, sel.track.videoId) : false));
  const toggleLike = useLibrary((s) => s.toggleLike);
  const saved = useOffline((s) => (sel ? !!s.items[sel.track.videoId] : false));
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState("");
  const close = () => {
    setMenu(null);
    setPicking(false);
    setName("");
  };
  const t = sel?.track;

  const addTo = (p) => {
    const added = useLibrary.getState().addToPlaylist(p.id, t);
    toast(added ? `Added to ${p.name}` : `Already in ${p.name}`);
    close();
  };
  const createAndAdd = (e) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    useLibrary.getState().createPlaylist(n, [t]);
    toast(`Created ${n}`);
    close();
  };

  return (
    <AnimatePresence>
      {sel && (
        <motion.div key="menu" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[90] bg-black/70" onClick={close}>
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-solid absolute inset-x-0 bottom-0 max-h-[85%] overflow-y-auto rounded-t-3xl px-3 pt-2"
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 14px)", boxShadow: "0 -20px 60px -20px rgb(var(--accent) / .45)" }}
          >
            <div className="mx-auto mb-3 mt-1 h-1 w-10 rounded-full bg-white/25" />
            <div className="flex items-center gap-3 px-3 pb-3">
              <Art src={t.thumbnail} className="h-14 w-14 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{t.title}</div>
                <div className="truncate font-mono text-[11px] text-chrome/50">{t.artist}</div>
              </div>
            </div>
            <div className="h-px bg-line" />

            {picking ? (
              <div className="py-2">
                <form onSubmit={createAndAdd} className="flex gap-2 px-3 pb-2 pt-1">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="New playlist name…"
                    className="min-w-0 flex-1 rounded-lg border border-line bg-white/5 px-3 py-2.5 text-[15px] outline-none focus:border-accent/70"
                  />
                  <button className="btn-chrome !px-4" disabled={!name.trim()}>
                    Create
                  </button>
                </form>
                {playlists.map((p) => (
                  <Row key={p.id} icon={<Disc size={20} />} label={p.name} sub={`${p.tracks.length}`} onClick={() => addTo(p)} />
                ))}
                {!playlists.length && <div className="meta px-3 py-3">No playlists yet — name one above.</div>}
              </div>
            ) : (
              <div className="py-1">
                <Row
                  icon={<PlayNext size={20} />}
                  label="Play next"
                  onClick={() => {
                    enqueue(t, { next: true });
                    toast("Playing next");
                    close();
                  }}
                />
                <Row
                  icon={<QueueIcon size={20} />}
                  label="Add to queue"
                  onClick={() => {
                    enqueue(t);
                    toast("Added to queue");
                    close();
                  }}
                />
                <Row icon={<Plus size={20} />} label="Add to playlist" onClick={() => setPicking(true)} />
                <Row
                  icon={<HeartSigil filled={liked} size={20} />}
                  label={liked ? "Remove from Liked Sigils" : "Add to Liked Sigils"}
                  onClick={() => {
                    toggleLike(t);
                    close();
                  }}
                />
                {saved ? (
                  <Row
                    icon={<Check size={20} />}
                    label="Remove download"
                    sub="saved"
                    onClick={() => {
                      removeTrack(t.videoId);
                      toast("Removed from offline");
                      close();
                    }}
                  />
                ) : (
                  <Row
                    icon={<Download size={20} />}
                    label="Download for offline"
                    onClick={() => {
                      downloadTrack(t);
                      toast("Downloading for offline…");
                      close();
                    }}
                  />
                )}
                {t.artists?.[0]?.id && (
                  <Row
                    icon={<Disc size={20} />}
                    label={`Go to ${t.artist}`}
                    onClick={() => {
                      close();
                      go("artist", t.artists[0].id);
                    }}
                  />
                )}
                {t.albumId && (
                  <Row
                    icon={<Disc size={20} />}
                    label="Go to album"
                    onClick={() => {
                      close();
                      go("album", t.albumId);
                    }}
                  />
                )}
                {sel.onRemove && (
                  <Row
                    danger
                    icon={<Trash size={20} />}
                    label="Remove from this list"
                    onClick={() => {
                      sel.onRemove();
                      close();
                    }}
                  />
                )}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
