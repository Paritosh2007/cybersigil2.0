import { useOffline, downloadTrack, removeTrack } from "../lib/offline";
import { useUI } from "../lib/ui";
import { Download, Check } from "./Icons";

// idle: arrow · downloading: progress ring · saved: lit check (click removes) · failed: retry
export default function DownloadButton({ track, size = 16, className = "", idleClass = "" }) {
  const id = track.videoId;
  const saved = useOffline((s) => !!s.items[id]);
  const job = useOffline((s) => s.jobs[id]);
  const online = useOffline((s) => s.online);
  const toast = useUI((s) => s.toast);
  const stop = (fn) => (e) => {
    e.stopPropagation();
    fn();
  };

  if (saved) {
    return (
      <button
        onClick={stop(() => {
          removeTrack(id);
          toast("Removed from offline");
        })}
        className={`btn-ghost !border-accent/60 !text-accent ${className}`}
        title="Saved offline — click to remove"
        aria-label="Remove offline copy"
        style={{ boxShadow: "0 0 12px rgb(var(--accent) / .35)" }}
      >
        <Check size={size} />
      </button>
    );
  }
  if (job && job.state !== "error") {
    const r = 9;
    const c = 2 * Math.PI * r;
    return (
      <span className={`btn-ghost pointer-events-none !border-accent/40 ${className}`} title={job.state === "queued" ? "Waiting…" : `Downloading ${Math.round(job.pct * 100)}%`}>
        <svg width={size} height={size} viewBox="0 0 24 24" className={job.state === "queued" ? "animate-pulse" : ""}>
          <circle cx="12" cy="12" r={r} fill="none" stroke="rgba(220,225,235,.2)" strokeWidth="2" />
          <circle
            cx="12"
            cy="12"
            r={r}
            fill="none"
            stroke="rgb(var(--accent))"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - Math.max(0.06, job.pct))}
            transform="rotate(-90 12 12)"
          />
        </svg>
      </span>
    );
  }
  const failed = job?.state === "error";
  return (
    <button
      onClick={stop(() => {
        downloadTrack(track);
        toast("Downloading for offline…");
      })}
      disabled={!online}
      className={`btn-ghost ${failed ? "!border-red-400/60 !text-red-300" : idleClass} ${className}`}
      title={!online ? "Connect to download" : failed ? `Failed: ${job.error}. Click to retry` : "Download for offline"}
      aria-label="Download for offline"
    >
      <Download size={size} />
    </button>
  );
}
