import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { useLibrary } from "../lib/store";
import { useUI } from "../lib/ui";
import { Plus, Check } from "./Icons";

// Button + portal popover listing playlists (and a quick "new playlist" field).
export default function AddToPlaylist({ track, className = "btn-ghost", size = 16 }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ x: 0, y: 0, up: false });
  const [name, setName] = useState("");
  const btn = useRef(null);
  const menu = useRef(null);
  const playlists = useLibrary((s) => s.playlists);
  const { addToPlaylist, createPlaylist } = useLibrary.getState();
  const toast = useUI((s) => s.toast);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (menu.current?.contains(e.target) || btn.current?.contains(e.target)) return;
      setOpen(false);
    };
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const toggle = (e) => {
    e.stopPropagation();
    if (!open) {
      const r = btn.current.getBoundingClientRect();
      const up = r.bottom + 280 > window.innerHeight;
      setPos({ x: Math.min(r.left, window.innerWidth - 250), y: up ? r.top - 6 : r.bottom + 6, up });
    }
    setOpen(!open);
  };

  const add = (p) => {
    const added = addToPlaylist(p.id, track);
    toast(added ? `Added to ${p.name}` : `Already in ${p.name}`);
    setOpen(false);
  };

  const create = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    const id = createPlaylist(name, [track]);
    toast(`Created ${name.trim()}`);
    setName("");
    setOpen(false);
    return id;
  };

  return (
    <>
      <button ref={btn} onClick={toggle} className={className} title="Add to playlist" aria-label="Add to playlist">
        <Plus size={size} />
      </button>
      {open &&
        createPortal(
          <motion.div
            ref={menu}
            initial={{ opacity: 0, y: pos.up ? 6 : -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-solid fixed z-[70] w-60 rounded-lg p-2 shadow-2xl"
            style={{ left: pos.x, top: pos.y, transform: pos.up ? "translateY(-100%)" : undefined }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="meta px-2 pb-2 pt-1">Add to playlist</div>
            <div className="max-h-48 overflow-y-auto">
              {playlists.length === 0 && <div className="px-2 py-2 text-xs text-chrome/40">No playlists yet.</div>}
              {playlists.map((p) => {
                const has = p.tracks.some((t) => t.videoId === track.videoId);
                return (
                  <button
                    key={p.id}
                    onClick={() => add(p)}
                    className="flex w-full items-center justify-between rounded px-2 py-2 text-left text-sm hover:bg-white/5"
                  >
                    <span className="truncate">{p.name}</span>
                    {has ? <Check size={14} className="text-chrome/70" /> : <span className="meta">{p.tracks.length}</span>}
                  </button>
                );
              })}
            </div>
            <form onSubmit={create} className="mt-2 flex gap-2 border-t border-line pt-2">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="New playlist…"
                className="min-w-0 flex-1 rounded bg-white/5 px-2 py-1.5 text-sm outline-none placeholder:text-chrome/30 focus:bg-white/10"
              />
              <button className="btn-ghost" aria-label="Create playlist">
                <Plus size={14} />
              </button>
            </form>
          </motion.div>,
          document.body
        )}
    </>
  );
}
