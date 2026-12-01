import { useEffect, useState } from "react";
import { useOffline } from "../lib/offline";

export default function Art({ src: remote, className = "", alt = "" }) {
  const local = useOffline((s) => (remote ? s.artByThumb[remote] : undefined)); // downloaded cover art
  const src = local || remote;
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setBad(false);
  }, [src]);
  if (!src || bad) {
    return (
      <div className={`flex items-center justify-center bg-glass ${className}`}>
        <svg viewBox="-50 -50 100 100" className="h-1/2 w-1/2 opacity-40">
          <path d="M0-44 7-12 44 0 7 12 0 44-7 12-44 0-7-12Z" fill="none" stroke="url(#chrome)" strokeWidth="2" />
        </svg>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => setBad(true)}
      className={`object-cover ${className}`}
    />
  );
}

// 2x2 collage used as a playlist cover
export function Cover({ tracks, className = "" }) {
  const imgs = tracks.slice(0, 4);
  if (imgs.length < 4) {
    return <Art src={imgs[0]?.thumbnail} className={`h-full w-full ${className}`} />;
  }
  return (
    <div className={`grid h-full w-full grid-cols-2 grid-rows-2 ${className}`}>
      {imgs.map((t) => (
        <Art key={t.videoId} src={t.thumbnail} className="h-full w-full" />
      ))}
    </div>
  );
}
