export function fmtTime(s) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// deterministic PRNG so a track always gets the same waveform silhouette
export function seeded(seed) {
  let a = hash(String(seed)) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function slimTrack(t) {
  return {
    videoId: t.videoId,
    title: t.title || "",
    artists: t.artists || [],
    artist: t.artist || (t.artists || []).map((a) => a.name).join(", "),
    album: t.album || null,
    albumId: t.albumId || null,
    duration: t.duration || 0,
    thumbnail: t.thumbnail || "",
    year: t.year || null,
    explicit: !!t.explicit,
  };
}

export function uniq(tracks) {
  const seen = new Set();
  return tracks.filter((t) => t && !seen.has(t.videoId) && seen.add(t.videoId));
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Still awake";
  if (h < 12) return "First light";
  if (h < 18) return "Afternoon static";
  return "Nightfall";
}

export function shuffled(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// O(1) "is this track liked?" — builds one Set per `liked` array identity instead of
// scanning the whole list for every row/card on every store update.
const likedSets = new WeakMap();
export function likedHas(liked, videoId) {
  let set = likedSets.get(liked);
  if (!set) {
    set = new Set(liked.map((l) => l.track.videoId));
    likedSets.set(liked, set);
  }
  return set.has(videoId);
}
