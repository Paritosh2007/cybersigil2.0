import { useMemo, useState } from "react";
import { useLibrary } from "../lib/store";
import { playList, playShuffled } from "../lib/player";
import TrackRow, { Reveal } from "../components/TrackRow";
import { HeartSigil } from "../components/Sigils";
import { Play, Shuffle, Search } from "../components/Icons";
import DownloadAll from "../components/DownloadAll";
import ViewHeader, { Empty } from "./ViewHeader";

const SORTS = {
  recent: ["Recently sealed", () => 0],
  title: ["Title", (a, b) => a.title.localeCompare(b.title)],
  artist: ["Artist", (a, b) => a.artist.localeCompare(b.artist)],
  duration: ["Duration", (a, b) => b.duration - a.duration],
};

export default function Liked() {
  const liked = useLibrary((s) => s.liked);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("recent");

  const tracks = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let list = liked.map((l) => l.track);
    if (needle)
      list = list.filter((t) => `${t.title} ${t.artist} ${t.album || ""}`.toLowerCase().includes(needle));
    if (sort !== "recent") list = [...list].sort(SORTS[sort][1]);
    return list;
  }, [liked, q, sort]);

  return (
    <div>
      <ViewHeader
        kicker="Collection"
        title={<h1 className="chrome-text font-display text-4xl font-black tracking-wide md:text-5xl">Liked Sigils</h1>}
        meta={`${liked.length} sealed track${liked.length === 1 ? "" : "s"}`}
        art={
          <div className="flex h-full w-full items-center justify-center bg-glass">
            <HeartSigil filled size={64} />
          </div>
        }
        actions={
          <>
            <button className="btn-chrome" disabled={!tracks.length} onClick={() => playList(tracks, 0)}>
              <Play size={14} /> Play
            </button>
            <button className="btn-outline" disabled={!tracks.length} onClick={() => playShuffled(tracks)}>
              <Shuffle size={14} /> Shuffle
            </button>
            <DownloadAll tracks={tracks} />
          </>
        }
      />

      {liked.length === 0 ? (
        <Empty>
          Nothing sealed yet.
          <br />
          Tap the sigil-heart on any track to keep it here.
        </Empty>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-4">
            <div className="relative min-w-[220px] flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-chrome/40" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Filter by title, artist, album…"
                className="w-full rounded-full border border-line bg-white/[0.03] py-2 pl-9 pr-4 text-sm outline-none placeholder:text-chrome/30 focus:border-chrome/50"
              />
            </div>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-full border border-line bg-glass px-4 py-2 font-mono text-[11px] uppercase tracking-widest text-chrome/80 outline-none"
            >
              {Object.entries(SORTS).map(([k, [label]]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {tracks.length === 0 && <Empty>No sigil matches “{q}”.</Empty>}
          <div className="space-y-0.5">
            {tracks.map((t, i) => (
              <Reveal key={t.videoId} i={i}>
                <TrackRow track={t} index={i} list={tracks} />
              </Reveal>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
