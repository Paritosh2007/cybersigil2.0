import { motion } from "framer-motion";
import { usePlayer, playTrack, enqueue, hoverWarm } from "../lib/player";
import { useLibrary } from "../lib/store";
import { useUI } from "../lib/ui";
import { fmtTime, likedHas } from "../lib/util";
import Art from "./Art";
import AddToPlaylist from "./AddToPlaylist";
import DownloadButton from "./DownloadButton";
import { ActiveSigil, HeartSigil } from "./Sigils";
import { Play, PlayNext, Trash, Dots } from "./Icons";

// Staggered reveal wrapper for rows / cards
export function Reveal({ i = 0, children, className = "" }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i, 10) * 0.02, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export default function TrackRow({ track, index = 0, list, handle, onRemove, showAlbum = true }) {
  const active = usePlayer((s) => s.current?.videoId === track.videoId);
  const playing = usePlayer((s) => s.playing);
  const liked = useLibrary((s) => likedHas(s.liked, track.videoId));
  const toggleLike = useLibrary((s) => s.toggleLike);
  const go = useUI((s) => s.go);
  const toast = useUI((s) => s.toast);
  const setMenuTrack = useUI((s) => s.setMenuTrack);
  const stop = (fn) => (e) => {
    e.stopPropagation();
    fn(e);
  };

  return (
    <div
      {...hoverWarm(track)}
      onClick={() => playTrack(track, list)}
      className={`group relative flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition max-md:gap-2.5 max-md:px-1.5 max-md:py-2.5 ${
        active ? "row-active shimmer" : "hover:bg-white/[0.04] hover:shadow-[inset_2px_0_0_rgb(var(--accent)/0.6)]"
      }`}
    >
      {handle}
      <div className="flex w-7 shrink-0 items-center justify-center font-mono text-[11px] text-chrome/40 max-md:hidden">
        {active ? (
          <ActiveSigil playing={playing} />
        ) : (
          <>
            <span className="group-hover:hidden">{String(index + 1).padStart(2, "0")}</span>
            <Play size={14} className="hidden text-chrome group-hover:block" />
          </>
        )}
      </div>
      <Art src={track.thumbnail} className="h-11 w-11 shrink-0 rounded max-md:h-12 max-md:w-12" />
      <div className="min-w-0 flex-1">
        <div className={`truncate text-sm font-semibold ${active ? "chrome-text" : ""}`}>
          {track.title}
          {track.explicit && <span className="ml-2 rounded border border-line px-1 font-mono text-[9px] text-chrome/50">E</span>}
        </div>
        <button
          onClick={stop(() => track.artists[0]?.id && go("artist", track.artists[0].id))}
          className="block max-w-full truncate text-left font-mono text-[11px] text-chrome/50 hover:text-chrome"
        >
          {track.artist}
        </button>
      </div>
      {showAlbum && (
        <button
          onClick={stop(() => track.albumId && go("album", track.albumId))}
          className="hidden w-1/4 truncate text-left font-mono text-[11px] text-chrome/40 hover:text-chrome md:block"
        >
          {track.album || ""}
        </button>
      )}
      <div className="flex shrink-0 items-center gap-1.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100 max-md:hidden">
        <button
          onClick={stop(() => {
            enqueue(track, { next: true });
            toast("Playing next");
          })}
          className="btn-ghost"
          title="Play next"
          aria-label="Play next"
        >
          <PlayNext size={16} />
        </button>
        <AddToPlaylist track={track} />
        {onRemove && (
          <button onClick={stop(onRemove)} className="btn-ghost" title="Remove" aria-label="Remove">
            <Trash size={16} />
          </button>
        )}
      </div>
      <DownloadButton track={track} idleClass="opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 max-md:hidden" />
      <button
        onClick={stop(() => toggleLike(track))}
        className={`shrink-0 p-1 transition max-md:p-2 ${liked ? "" : "text-chrome/40 hover:text-chrome"}`}
        title={liked ? "Remove from Liked Sigils" : "Add to Liked Sigils"}
        aria-label="Like"
      >
        <HeartSigil filled={liked} size={18} />
      </button>
      <div className="w-11 shrink-0 text-right font-mono text-[11px] text-chrome/45 max-md:hidden">
        {track.duration ? fmtTime(track.duration) : "–:––"}
      </div>
      <button
        onClick={stop(() => setMenuTrack({ track, onRemove }))}
        className="hidden shrink-0 p-2 text-chrome/60 max-md:block"
        aria-label="More options"
      >
        <Dots size={20} />
      </button>
    </div>
  );
}
