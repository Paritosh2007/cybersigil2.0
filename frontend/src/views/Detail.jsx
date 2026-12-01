import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useLibrary } from "../lib/store";
import { useUI } from "../lib/ui";
import { playList, playShuffled } from "../lib/player";
import TrackRow, { Reveal } from "../components/TrackRow";
import Art from "../components/Art";
import { AlbumCard } from "../components/Cards";
import { SigilSpinner } from "../components/Sigils";
import { Play, Shuffle, Plus } from "../components/Icons";
import DownloadAll from "../components/DownloadAll";
import ViewHeader, { Empty } from "./ViewHeader";

// Album or artist page (kind = "album" | "artist")
export default function Detail({ kind, id }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const go = useUI((s) => s.go);
  const toast = useUI((s) => s.toast);

  useEffect(() => {
    const ac = new AbortController();
    setData(null);
    setError(null);
    (kind === "album" ? api.album(id, ac.signal) : api.artist(id, ac.signal))
      .then(setData)
      .catch((e) => e.name !== "AbortError" && setError(e.message));
    return () => ac.abort();
  }, [kind, id]);

  if (error) return <Empty>{error}</Empty>;
  if (!data)
    return (
      <div className="flex justify-center py-24">
        <SigilSpinner size={56} />
      </div>
    );

  const tracks = kind === "album" ? data.tracks : data.songs;

  const radio = async () => {
    const seed = tracks[0];
    if (!seed) return;
    try {
      const r = await api.radio(seed.videoId, 30);
      playList([seed, ...r.tracks], 0);
    } catch (e) {
      toast(e.message);
    }
  };

  return (
    <div>
      <ViewHeader
        kicker={kind === "album" ? "Album" : "Artist"}
        round={kind === "artist"}
        art={<Art src={data.thumbnail} className="h-full w-full" />}
        title={
          <h1 className="chrome-text font-display text-4xl font-black tracking-wide md:text-5xl">
            {kind === "album" ? data.title : data.name}
          </h1>
        }
        meta={
          kind === "album"
            ? [data.artist, data.year, `${tracks.length} tracks`].filter(Boolean).join(" · ")
            : `${tracks.length} top songs · ${data.albums.length} releases`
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
            {kind === "artist" && (
              <button className="btn-outline" disabled={!tracks.length} onClick={radio}>
                Radio
              </button>
            )}
            {kind === "album" && (
              <button
                className="btn-outline"
                disabled={!tracks.length}
                onClick={() => {
                  const pid = createPlaylist(data.title, tracks);
                  toast(`Saved as playlist “${data.title}”`);
                  go("playlist", pid);
                }}
              >
                <Plus size={14} /> Save as playlist
              </button>
            )}
          </>
        }
      />

      {kind === "artist" && data.description && (
        <p className="mb-8 line-clamp-4 max-w-3xl text-sm leading-6 text-chrome/55">{data.description}</p>
      )}

      {tracks.length === 0 && <Empty>No playable tracks found.</Empty>}
      <div className="space-y-0.5">
        {tracks.map((t, i) => (
          <Reveal key={t.videoId} i={i}>
            <TrackRow track={t} index={i} list={tracks} showAlbum={kind === "artist"} />
          </Reveal>
        ))}
      </div>

      {kind === "artist" && data.albums.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-4 font-display text-xl font-bold tracking-wide">Discography</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-5">
            {data.albums.map((al, i) => (
              <AlbumCard key={al.browseId} album={al} i={i} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
