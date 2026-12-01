import { motion } from "framer-motion";
import { playTrack, usePlayer, hoverWarm } from "../lib/player";
import { useLibrary } from "../lib/store";
import { useUI } from "../lib/ui";
import { likedHas } from "../lib/util";
import Art from "./Art";
import Tilt from "./Tilt";
import { SigilDivider, HeartSigil, ActiveSigil } from "./Sigils";
import { Play } from "./Icons";

export function Shelf({ title, subtitle, children, i = 0 }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.05, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="mb-10"
    >
      <div className="mb-3 flex items-end justify-between gap-4 px-1">
        <div>
          <h2 className="font-display text-xl font-bold tracking-wide md:text-2xl">{title}</h2>
          {subtitle && <div className="meta mt-1">{subtitle}</div>}
        </div>
      </div>
      <SigilDivider className="mb-4 opacity-70" />
      <div className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-3">{children}</div>
    </motion.section>
  );
}

export function TrackCard({ track, list, i = 0 }) {
  const active = usePlayer((s) => s.current?.videoId === track.videoId);
  const playing = usePlayer((s) => s.playing);
  const liked = useLibrary((s) => likedHas(s.liked, track.videoId));
  const toggleLike = useLibrary((s) => s.toggleLike);
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i, 8) * 0.025 }}
      whileHover={{ y: -4 }}
      className="group w-40 shrink-0 cursor-pointer"
      {...hoverWarm(track)}
      onClick={() => playTrack(track, list)}
    >
      <Tilt className={`relative aspect-square overflow-hidden rounded-lg border ${active ? "sigil-border border-transparent" : "border-line"}`}>
        <Art src={track.thumbnail} className="h-full w-full transition duration-500 group-hover:scale-105" />
        <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
          <div className="rounded-full border border-chrome/60 bg-black/50 p-3 backdrop-blur">
            <Play size={20} />
          </div>
        </div>
        {active && (
          <div className="absolute left-2 top-2 rounded bg-black/60 p-1 backdrop-blur">
            <ActiveSigil playing={playing} size={16} />
          </div>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation();
            toggleLike(track);
          }}
          className={`absolute right-2 top-2 rounded-full bg-black/55 p-1.5 backdrop-blur transition ${
            liked ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          }`}
          aria-label="Like"
        >
          <HeartSigil filled={liked} size={16} />
        </button>
      </Tilt>
      <div className="mt-2 truncate text-sm font-semibold">{track.title}</div>
      <div className="truncate font-mono text-[11px] text-chrome/50">{track.artist}</div>
    </motion.div>
  );
}

export function AlbumCard({ album, i = 0 }) {
  const go = useUI((s) => s.go);
  return (
    <motion.button
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i, 8) * 0.025 }}
      whileHover={{ y: -4 }}
      onClick={() => go("album", album.browseId)}
      className="group w-40 shrink-0 text-left"
    >
      <Tilt className="relative aspect-square overflow-hidden rounded-lg border border-line">
        <Art src={album.thumbnail} className="h-full w-full transition duration-500 group-hover:scale-105" />
      </Tilt>
      <div className="mt-2 truncate text-sm font-semibold">{album.title}</div>
      <div className="truncate font-mono text-[11px] text-chrome/50">
        {[album.year, album.artist].filter(Boolean).join(" · ")}
      </div>
    </motion.button>
  );
}

export function ArtistCard({ artist, i = 0 }) {
  const go = useUI((s) => s.go);
  return (
    <motion.button
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i, 8) * 0.025 }}
      whileHover={{ y: -4 }}
      onClick={() => go("artist", artist.browseId)}
      className="group w-40 shrink-0 text-center"
    >
      <Tilt className="relative mx-auto aspect-square w-36 overflow-hidden rounded-full border border-line" max={14}>
        <Art src={artist.thumbnail} className="h-full w-full transition duration-500 group-hover:scale-105" />
      </Tilt>
      <div className="mt-2 truncate text-sm font-semibold">{artist.name}</div>
      <div className="meta">Artist</div>
    </motion.button>
  );
}
