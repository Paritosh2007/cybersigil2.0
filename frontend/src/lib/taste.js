// Taste model: every listening event nudges weights on the artists and tags of a track.
// YouTube Music metadata has no genre or BPM field, so "tags" are derived from what the
// catalog does give us: era (release year), and mood/format cues found in the title/album.

export const WEIGHTS = {
  play: 1, // started and actually played
  complete: 2, // listened to the end
  skip: -1.5, // bailed early (<30s or <50%)
  replay: 2.5, // came back to a track played recently
  like: 5,
  unlike: -5,
};

const MOOD_CUES = [
  ["chill", /\b(lo-?fi|chill|relax|calm|sleep|ambient)\b/i],
  ["acoustic", /\b(acoustic|unplugged|piano version)\b/i],
  ["live", /\b(live|concert|session)\b/i],
  ["remix", /\b(remix|rework|bootleg|flip)\b/i],
  ["instrumental", /\b(instrumental|ost|score|theme)\b/i],
  ["slowed", /\b(slowed|reverb|sped up|nightcore)\b/i],
  ["nocturnal", /\b(night|midnight|dark|moon|shadow)\b/i],
  ["romantic", /\b(love|heart|kiss|baby)\b/i],
  ["party", /\b(party|dance|club|bass|drop)\b/i],
];

export function eraTag(year) {
  const y = parseInt(year, 10);
  if (!y || y < 1950) return null;
  if (y >= 2020) return "2020s";
  return `${Math.floor(y / 10) * 10}s`;
}

export function tagsFor(track) {
  const tags = [];
  const hay = `${track.title || ""} ${track.album || ""}`;
  for (const [tag, re] of MOOD_CUES) if (re.test(hay)) tags.push(tag);
  const era = eraTag(track.year);
  if (era) tags.push(era);
  return tags;
}

export const emptyTaste = () => ({ artists: {}, tags: {}, events: 0 });

function decay(t) {
  for (const k of Object.keys(t.artists)) {
    const w = t.artists[k].w * 0.96;
    if (Math.abs(w) < 0.25) delete t.artists[k];
    else t.artists[k] = { ...t.artists[k], w };
  }
  for (const k of Object.keys(t.tags)) {
    const w = t.tags[k] * 0.96;
    if (Math.abs(w) < 0.25) delete t.tags[k];
    else t.tags[k] = w;
  }
}

export function applyTaste(taste, track, kind) {
  const w = WEIGHTS[kind] ?? 0;
  const next = { artists: { ...taste.artists }, tags: { ...taste.tags }, events: (taste.events || 0) + 1 };
  for (const a of track.artists || []) {
    const cur = next.artists[a.name] || { w: 0, id: a.id || null };
    next.artists[a.name] = { w: cur.w + w, id: cur.id || a.id || null };
  }
  for (const tg of tagsFor(track)) next.tags[tg] = (next.tags[tg] || 0) + w * 0.6;
  if (next.events % 25 === 0) decay(next);
  return next;
}

export function addTag(taste, tag, w) {
  return { ...taste, tags: { ...taste.tags, [tag]: (taste.tags[tag] || 0) + w } };
}

export function topArtists(taste, n = 5) {
  return Object.entries(taste.artists)
    .filter(([, v]) => v.w > 0.5)
    .sort((a, b) => b[1].w - a[1].w)
    .slice(0, n)
    .map(([name, v]) => ({ name, id: v.id, w: v.w }));
}

export function topTags(taste, n = 5) {
  return Object.entries(taste.tags)
    .filter(([, w]) => w > 0.5)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([tag, w]) => ({ tag, w }));
}

export function scoreTrack(taste, track) {
  let s = 0;
  for (const a of track.artists || []) s += taste.artists[a.name]?.w || 0;
  for (const tg of tagsFor(track)) s += (taste.tags[tg] || 0) * 0.5;
  return s;
}

export const tagLabel = (t) => t.charAt(0).toUpperCase() + t.slice(1);
