import { useEffect, useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { useLibrary } from "../lib/store";
import { useUI } from "../lib/ui";
import { playList, playShuffled } from "../lib/player";
import TrackRow from "../components/TrackRow";
import { Cover } from "../components/Art";
import { Play, Shuffle, Trash, Grip } from "../components/Icons";
import DownloadAll from "../components/DownloadAll";
import ViewHeader, { Empty } from "./ViewHeader";

function Item({ track, index, list, onRemove }) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      as="div"
      value={track}
      dragListener={false}
      dragControls={controls}
      whileDrag={{ scale: 1.01, boxShadow: "0 12px 34px rgba(0,0,0,.65)", background: "#0D0D0F", zIndex: 5 }}
      className="rounded-lg"
    >
      <TrackRow
        track={track}
        index={index}
        list={list}
        onRemove={onRemove}
        handle={
          <div
            onPointerDown={(e) => controls.start(e)}
            onClick={(e) => e.stopPropagation()}
            className="cursor-grab touch-none p-1 text-chrome/30 hover:text-chrome"
            aria-label="Drag to reorder"
          >
            <Grip size={16} />
          </div>
        }
      />
    </Reorder.Item>
  );
}

export default function PlaylistView({ id }) {
  const playlist = useLibrary((s) => s.playlists.find((p) => p.id === id));
  const { renamePlaylist, deletePlaylist, removeFromPlaylist, reorderPlaylist } = useLibrary.getState();
  const go = useUI((s) => s.go);
  const toast = useUI((s) => s.toast);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    setEditing(false);
    setConfirming(false);
  }, [id]);

  if (!playlist) return <Empty>This playlist has dissolved.</Empty>;
  const tracks = playlist.tracks;
  const total = tracks.reduce((n, t) => n + (t.duration || 0), 0);

  const commit = () => {
    renamePlaylist(id, name);
    setEditing(false);
  };

  return (
    <div>
      <ViewHeader
        kicker="Playlist"
        art={<Cover tracks={tracks} />}
        title={
          editing ? (
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === "Enter") commit();
                if (e.key === "Escape") setEditing(false);
              }}
              className="w-full border-0 border-b border-chrome/50 bg-transparent font-display text-4xl font-black tracking-wide outline-none"
            />
          ) : (
            <h1
              onClick={() => {
                setName(playlist.name);
                setEditing(true);
              }}
              title="Click to rename"
              className="chrome-text cursor-text truncate font-display text-4xl font-black tracking-wide md:text-5xl"
            >
              {playlist.name}
            </h1>
          )
        }
        meta={`${tracks.length} track${tracks.length === 1 ? "" : "s"} · ${Math.round(total / 60)} min`}
        actions={
          <>
            <button className="btn-chrome" disabled={!tracks.length} onClick={() => playList(tracks, 0)}>
              <Play size={14} /> Play
            </button>
            <button className="btn-outline" disabled={!tracks.length} onClick={() => playShuffled(tracks)}>
              <Shuffle size={14} /> Shuffle
            </button>
            <DownloadAll tracks={tracks} />
            <button
              className={`btn-outline ${confirming ? "!border-red-400/60 !text-red-300" : ""}`}
              onClick={() => {
                if (!confirming) return setConfirming(true);
                deletePlaylist(id);
                toast("Playlist deleted");
                go("home");
              }}
              onMouseLeave={() => setConfirming(false)}
            >
              <Trash size={14} /> {confirming ? "Confirm delete" : "Delete"}
            </button>
          </>
        }
      />

      {tracks.length === 0 ? (
        <Empty>
          Empty vessel.
          <br />
          Use the + on any track to add it here.
        </Empty>
      ) : (
        <>
          <div className="meta mb-2 px-3">Drag the handle to reorder</div>
          <Reorder.Group as="div" axis="y" values={tracks} onReorder={(v) => reorderPlaylist(id, v)} className="space-y-0.5">
            {tracks.map((t, i) => (
              <Item key={t.videoId} track={t} index={i} list={tracks} onRemove={() => removeFromPlaylist(id, t.videoId)} />
            ))}
          </Reorder.Group>
        </>
      )}
    </div>
  );
}
