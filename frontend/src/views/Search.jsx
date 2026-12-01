import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { api } from "../lib/api";
import { useUI } from "../lib/ui";
import TrackRow, { Reveal } from "../components/TrackRow";
import { AlbumCard, ArtistCard } from "../components/Cards";
import { SigilSpinner, SigilDivider } from "../components/Sigils";
import { Search as SearchIcon } from "../components/Icons";
import { Empty } from "./ViewHeader";
import { useOffline } from "../lib/offline";

const cache = new Map();
const TABS = [
  ["songs", "Songs"],
  ["albums", "Albums"],
  ["artists", "Artists"],
];

export default function Search() {
  const query = useUI((s) => s.query);
  const setQuery = useUI((s) => s.setQuery);
  const [tab, setTab] = useState("songs");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const online = useOffline((s) => s.online);
  const saved = useOffline((s) => s.items);

  useEffect(() => {
    const q = query.trim();
    if (!online) return; // offline: handled below by searching the downloaded songs
    setError(null);
    if (!q) {
      setData(null);
      setLoading(false);
      return;
    }
    if (cache.has(q)) {
      setData(cache.get(q));
      setLoading(false);
      return;
    }
    const ac = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const [songs, albums, artists] = await Promise.all([
          api.search(q, "songs", 25, ac.signal),
          api.search(q, "albums", 14, ac.signal),
          api.search(q, "artists", 14, ac.signal),
        ]);
        const value = { songs: songs.results, albums: albums.results, artists: artists.results };
        cache.set(q, value);
        setData(value);
        setLoading(false);
      } catch (e) {
        if (e.name === "AbortError") return;
        setError(e.message);
        setLoading(false);
      }
    }, 350); // debounce
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [query, online]);

  if (!online) {
    const q = query.trim().toLowerCase();
    const hits = Object.values(saved)
      .map((i) => i.track)
      .filter((t) => !q || `${t.title} ${t.artist} ${t.album || ""}`.toLowerCase().includes(q));
    return (
      <div>
        <div className="relative mb-2">
          <SearchIcon size={22} className="absolute left-1 top-1/2 -translate-y-1/2 text-chrome/40" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Offline — search your downloaded songs…"
            className="field !pl-10"
            spellCheck={false}
          />
        </div>
        <SigilDivider className="mb-4 opacity-60" />
        {hits.length === 0 && <Empty>{Object.keys(saved).length ? "No downloaded song matches." : "You're offline and nothing is downloaded yet."}</Empty>}
        <div className="space-y-0.5">
          {hits.map((t, i) => (
            <Reveal key={t.videoId} i={i}>
              <TrackRow track={t} index={i} list={hits} />
            </Reveal>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="relative mb-2">
        <SearchIcon size={22} className="absolute left-1 top-1/2 -translate-y-1/2 text-chrome/40" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search songs, artists, albums…"
          className="field !pl-10"
          spellCheck={false}
        />
        {loading && <SigilSpinner size={28} className="absolute right-1 top-1/2 -translate-y-1/2" />}
      </div>

      <div className="mb-4 flex gap-6">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`relative py-2 font-display text-sm font-bold uppercase tracking-[0.2em] transition ${
              tab === key ? "text-white" : "text-chrome/40 hover:text-chrome/80"
            }`}
          >
            {label}
            {data && <span className="ml-2 font-mono text-[10px] text-chrome/35">{data[key].length}</span>}
            {tab === key && (
              <motion.span layoutId="search-tab" className="absolute inset-x-0 -bottom-px h-px bg-white" style={{ boxShadow: "0 0 8px #fff" }} />
            )}
          </button>
        ))}
      </div>
      <SigilDivider className="mb-4 opacity-60" />

      {error && <Empty>{error}</Empty>}
      {!query.trim() && !error && <Empty>Type to search the whole catalog.<br />Millions of songs, no interruptions.</Empty>}
      {data && !error && data[tab].length === 0 && <Empty>Nothing answered that call.</Empty>}

      {data && tab === "songs" && (
        <div key={query} className="space-y-0.5">
          {data.songs.map((t, i) => (
            <Reveal key={t.videoId} i={i}>
              <TrackRow track={t} index={i} list={data.songs} />
            </Reveal>
          ))}
        </div>
      )}
      {data && tab === "albums" && (
        <div key={query} className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-5">
          {data.albums.map((al, i) => (
            <AlbumCard key={al.browseId} album={al} i={i} />
          ))}
        </div>
      )}
      {data && tab === "artists" && (
        <div key={query} className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-5">
          {data.artists.map((ar, i) => (
            <ArtistCard key={ar.browseId} artist={ar} i={i} />
          ))}
        </div>
      )}
    </div>
  );
}
