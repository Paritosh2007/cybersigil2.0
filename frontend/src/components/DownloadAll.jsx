import { useOffline, downloadMany } from "../lib/offline";
import { useUI } from "../lib/ui";
import { Download, Check } from "./Icons";

// "Download all" for a playlist / album / liked list. Only fetches what's missing.
export default function DownloadAll({ tracks }) {
  const items = useOffline((s) => s.items);
  const jobs = useOffline((s) => s.jobs);
  const online = useOffline((s) => s.online);
  const toast = useUI((s) => s.toast);
  const ids = [...new Set(tracks.map((t) => t.videoId))];
  const saved = ids.filter((id) => items[id]).length;
  const busy = ids.filter((id) => jobs[id] && jobs[id].state !== "error").length;
  const missing = tracks.filter((t) => !items[t.videoId] && !(jobs[t.videoId] && jobs[t.videoId].state !== "error"));

  if (!ids.length) return null;
  if (saved === ids.length) {
    return (
      <span className="btn-outline pointer-events-none !border-accent/60 !text-accent">
        <Check size={14} /> Saved offline
      </span>
    );
  }
  if (busy > 0) {
    return (
      <span className="btn-outline pointer-events-none !border-accent/40">
        <span className="h-2 w-2 animate-pulse rotate-45 bg-accent" /> Downloading {saved}/{ids.length}
      </span>
    );
  }
  return (
    <button
      className="btn-outline"
      disabled={!online}
      title={online ? "" : "Connect to download"}
      onClick={() => {
        downloadMany(missing);
        toast(`Downloading ${missing.length} track${missing.length === 1 ? "" : "s"}…`);
      }}
    >
      <Download size={14} /> {saved ? `Download ${missing.length} more` : `Download all (${ids.length})`}
    </button>
  );
}
