// Builds the Home "For You" shelves from the weighted taste profile.
// Fresh candidates come from YouTube Music (radio / search); anything already played or liked is filtered out.
import { api } from "./api";
import { useLibrary } from "./store";
import { topArtists, topTags, scoreTrack, tagLabel } from "./taste";
import { uniq } from "./util";

let cache = null;

export async function getShelves(force = false) {
  const { taste } = useLibrary.getState();
  const sig = Math.floor((taste.events || 0) / 12);
  if (!force && cache && cache.sig === sig && Date.now() - cache.at < 20 * 60 * 1000) return cache.value;
  const value = await build();
  cache = { at: Date.now(), sig, value };
  return value;
}

const heat = (p) => p.w + (Date.now() - p.last < 7 * 864e5 ? 2 : 0);

async function coldStart() {
  const shelves = [];
  try {
    const { shelves: raw } = await api.home();
    raw.slice(0, 4).forEach((s, i) => shelves.push({ id: `home-${i}`, title: s.title, tracks: s.tracks, albums: s.albums }));
  } catch {
    /* fall through to searches */
  }
  if (shelves.length < 2) {
    const queries = [
      ["Top hits right now", "top hits"],
      ["Night drive", "night drive playlist"],
      ["Deep focus", "focus instrumental"],
    ];
    const res = await Promise.allSettled(queries.map(([, q]) => api.search(q, "songs", 14)));
    res.forEach((r, i) => {
      if (r.status === "fulfilled" && r.value.results.length)
        shelves.push({ id: `cold-${i}`, title: queries[i][0], tracks: r.value.results, albums: [] });
    });
    if (!shelves.length) {
      const failed = res.find((r) => r.status === "rejected");
      throw failed ? failed.reason : new Error("The archive returned nothing.");
    }
  }
  return shelves;
}

async function deepCuts(names, known) {
  for (const name of names) {
    try {
      const { results } = await api.search(name, "songs", 40);
      const own = results.filter((t) => t.artists.some((a) => a.name.toLowerCase() === name.toLowerCase()));
      // skip the very top results (the hits you already know), keep the unplayed rest
      const deep = own.slice(5).filter((t) => !known.has(t.videoId));
      if (deep.length >= 4) return { name, tracks: deep.slice(0, 14) };
    } catch {
      /* try next artist */
    }
  }
  return null;
}

async function build() {
  const { plays, taste, history, liked } = useLibrary.getState();
  const arts = topArtists(taste, 6);
  if (!arts.length) return { cold: true, shelves: await coldStart() };

  const known = new Set(Object.keys(plays));
  liked.forEach((l) => known.add(l.track.videoId));

  const shelves = [];
  const heavy = Object.values(plays)
    .filter((p) => p.w > 0)
    .sort((a, b) => heat(b) - heat(a))
    .slice(0, 14)
    .map((p) => p.track);
  if (heavy.length >= 3)
    shelves.push({ id: "heavy", title: "Heavy Rotation", subtitle: "the tracks you keep returning to", tracks: heavy, albums: [] });

  const seen = new Set();
  const recent = [];
  for (const h of history) {
    if (seen.has(h.videoId)) continue;
    seen.add(h.videoId);
    if (plays[h.videoId]) recent.push(plays[h.videoId].track);
    if (recent.length >= 14) break;
  }
  if (recent.length >= 3)
    shelves.push({ id: "recent", title: "Recently Sealed", subtitle: "your last listens", tracks: recent, albums: [] });

  const seedFor = (name) =>
    liked.map((l) => l.track).find((t) => t.artists.some((a) => a.name === name)) ||
    Object.values(plays)
      .filter((p) => p.track.artists.some((a) => a.name === name))
      .sort((a, b) => b.w - a.w)[0]?.track;

  const becauseNames = arts.slice(0, 2).map((a) => a.name);
  const jobs = [];
  becauseNames.forEach((name) => {
    const seed = seedFor(name);
    if (seed) jobs.push(api.radio(seed.videoId, 30).then((r) => ({ kind: "because", name, tracks: r.tracks })));
  });
  const driftSeeds = heavy.filter((t) => !becauseNames.includes(t.artists[0]?.name)).slice(0, 2);
  const seeds = driftSeeds.length ? driftSeeds : heavy.slice(0, 2);
  if (seeds.length)
    jobs.push(
      Promise.all(seeds.map((s) => api.radio(s.videoId, 30).then((r) => r.tracks).catch(() => []))).then((a) => ({
        kind: "drift",
        tracks: a.flat(),
      }))
    );
  jobs.push(deepCuts(arts.slice(0, 3).map((a) => a.name), known).then((d) => ({ kind: "deep", deep: d })));

  const results = await Promise.allSettled(jobs);
  const ok = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
  if (!ok.length && !shelves.length) throw results[0]?.reason || new Error("The archive is unreachable.");

  ok.filter((r) => r.kind === "because").forEach((r) => {
    const tracks = uniq(r.tracks.filter((t) => !known.has(t.videoId))).slice(0, 14);
    if (tracks.length >= 3)
      shelves.push({ id: `because-${r.name}`, title: `Because you liked ${r.name}`, subtitle: "fresh, unplayed", tracks, albums: [] });
  });

  const drift = ok.find((r) => r.kind === "drift");
  if (drift) {
    const ranked = uniq(drift.tracks.filter((t) => !known.has(t.videoId)))
      .map((t) => ({ t, s: scoreTrack(taste, t) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 14)
      .map((x) => x.t);
    if (ranked.length >= 3) {
      const tag = topTags(taste, 1)[0]?.tag;
      shelves.push({
        id: "drift",
        title: `Sonic Drift: ${tag ? tagLabel(tag) : arts[0].name} Mix`,
        subtitle: "ranked by your taste signature",
        tracks: ranked,
        albums: [],
      });
    }
  }

  const deep = ok.find((r) => r.kind === "deep")?.deep;
  if (deep)
    shelves.push({ id: "deep", title: "Deep Cuts", subtitle: `past the hits — ${deep.name}`, tracks: deep.tracks, albums: [] });

  return { cold: false, shelves };
}
