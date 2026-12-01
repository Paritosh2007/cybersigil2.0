import { useMemo } from "react";
import { useOffline, removeTrack, removeAll, totalBytes, fmtBytes } from "../lib/offline";
import { playList, playShuffled } from "../lib/player";
import { useUI } from "../lib/ui";
import TrackRow, { Reveal } from "../components/TrackRow";
import { Play, Shuffle, Trash, Download } from "../components/Icons";
import ViewHeader, { Empty } from "./ViewHeader";
import { useState } from "react";

export default function Downloads() {
  const items = useOffline((s) => s.items);
  const jobs = useOffline((s) => s.jobs);
  const mode = useOffline((s) => s.mode);
  const online = useOffline((s) => s.online);
  const toast = useUI((s) => s.toast);
  const [confirming, setConfirming] = useState(false);

  const tracks = useMemo(
    () => Object.values(items).sort((a, b) => b.at - a.at).map((i) => i.track),
    [items]
  );
  const pending = Object.entries(jobs).filter(([, j]) => j.state !== "error");
  const failed = Object.entries(jobs).filter(([, j]) => j.state === "error");

  return (
    <div>
      <ViewHeader
        kicker={online ? "Stored on this device" : "Offline — everything here still plays"}
        title={<h1 className="chrome-text font-display text-4xl font-black tracking-wide md:text-5xl">Offline Vault</h1>}
        meta={`${tracks.length} sound${tracks.length === 1 ? "" : "s"} · ${fmtBytes(totalBytes(items))} · ${
          mode === "server" ? "kept in the app's data folder" : "kept inside this app"
        }`}
        art={
          <div className="flex h-full w-full items-center justify-center bg-glass text-accent">
            <Download size={56} />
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
            <button
              className={`btn-outline ${confirming ? "!border-red-400/60 !text-red-300" : ""}`}
              disabled={!tracks.length}
              onMouseLeave={() => setConfirming(false)}
              onClick={() => {
                if (!confirming) return setConfirming(true);
                removeAll();
                setConfirming(false);
                toast("Offline vault emptied");
              }}
            >
              <Trash size={14} /> {confirming ? "Confirm — delete all" : "Clear all"}
            </button>
          </>
        }
      />

      {(pending.length > 0 || failed.length > 0) && (
        <div className="glass mb-4 rounded-xl p-4">
          {pending.length > 0 && (
            <div className="meta">
              Downloading {pending.length} track{pending.length === 1 ? "" : "s"}…
            </div>
          )}
          {failed.length > 0 && (
            <div className="meta mt-1 !text-red-300/80">
              {failed.length} download{failed.length === 1 ? "" : "s"} failed — press the download button on the track to retry.
            </div>
          )}
        </div>
      )}

      {tracks.length === 0 ? (
        <Empty>
          Nothing saved yet.
          <br />
          Press the download arrow on any track, or “Download all” on a playlist, album or Liked Sigils.
        </Empty>
      ) : (
        <div className="space-y-0.5">
          {tracks.map((t, i) => (
            <Reveal key={t.videoId} i={i}>
              <TrackRow track={t} index={i} list={tracks} onRemove={() => removeTrack(t.videoId)} />
            </Reveal>
          ))}
        </div>
      )}
    </div>
  );
}
