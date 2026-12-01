import { create } from "zustand";
import { api } from "./api";
import { getAudio, ensureGraph } from "./audio";
import { useLibrary } from "./store";
import { scoreTrack } from "./taste";
import { slimTrack, shuffled } from "./util";
import { useOffline, audioSource } from "./offline";

let qidSeq = 0;
const mk = (t, extra = {}) => ({ qid: ++qidSeq, track: slimTrack(t), ...extra });

let session = null; // { track, started, kind } for the track currently loaded
let prevStack = [];
let playedQ = new Set(); // qids heard in this shuffle cycle
let errStreak = 0;
let extPromise = null;
let prefetchedFor = null;
let initialized = false;
const yearCache = new Map(); // albumId -> year
const warmed = new Set(); // videoIds the backend was already asked to download

// Hovering a track for a moment starts its download, so the click feels instant.
let hoverTimer = null;
export const hoverWarm = (track) => ({
  onMouseEnter: () => {
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => warm({ track }), 250);
  },
  onMouseLeave: () => clearTimeout(hoverTimer),
});

// ask the backend to start downloading a track now (it answers 204 immediately)
function warm(item) {
  const id = item?.track?.videoId;
  if (!id || warmed.has(id) || useOffline.getState().items[id] || !navigator.onLine) return;
  warmed.add(id);
  if (warmed.size > 200) warmed.clear();
  fetch(api.streamUrl(id), { headers: { Range: "bytes=0-1" } }).catch(() => {});
}

export const usePlayer = create(() => ({
  queue: [], // [{ qid, track, radio? }]
  index: -1,
  current: null,
  playing: false,
  loading: false,
  error: null,
  time: 0,
  duration: 0,
  shuffle: false,
  repeat: "off", // off | all | one
  volume: useLibrary.getState().settings.volume ?? 0.85,
  muted: false,
  radioLoading: false,
  nowPlayingOpen: false,
  queueOpen: false,
}));

const P = () => usePlayer.getState();
const setP = (p) => usePlayer.setState(p);
const rec = (kind, track) => useLibrary.getState().recordEvent(kind, track);

// ---------------------------------------------------------------- sessions --
function finishSession(reason) {
  if (!session) return;
  const s = session;
  session = null;
  if (!s.started) return;
  const a = getAudio();
  if (reason === "ended") {
    rec("complete", s.track);
    return;
  }
  const dur = a.duration || s.track.duration || 0;
  const listened = a.currentTime || 0;
  if (listened < 30 && (!dur || listened < dur * 0.5)) rec("skip", s.track); // early skip = negative signal
}

function enrich(track) {
  if (track.year || !track.albumId) return;
  const apply = (y) => y && useLibrary.getState().enrichYear(track.videoId, y);
  if (yearCache.has(track.albumId)) return apply(yearCache.get(track.albumId));
  api
    .album(track.albumId)
    .then((al) => {
      yearCache.set(track.albumId, al.year);
      apply(al.year);
    })
    .catch(() => {});
}

// ------------------------------------------------------------------ loading --
// first queue index after `from` that can play right now (saved, or we're online)
function nextPlayable(from) {
  const { queue } = P();
  const items = useOffline.getState().items;
  for (let k = from + 1; k < queue.length; k++) if (items[queue[k].track.videoId]) return k;
  return -1;
}

async function load(i) {
  const item = P().queue[i];
  if (!item) return;
  finishSession("switch");
  const a = getAudio();
  ensureGraph();
  playedQ.add(item.qid);
  const track = item.track;
  const saved = !!useOffline.getState().items[track.videoId];

  // offline: hop over anything that isn't downloaded instead of erroring on it
  if (!saved && !navigator.onLine) {
    const j = nextPlayable(i);
    if (j >= 0) return load(j);
    a.pause();
    setP({ index: i, current: track, loading: false, playing: false, error: "Offline — this track isn't downloaded" });
    return;
  }

  const recent = useLibrary.getState().history.slice(0, 15).some((h) => h.videoId === track.videoId);
  session = { track, started: false, kind: recent ? "replay" : "play" };
  prefetchedFor = null;
  setP({ index: i, current: track, loading: true, error: null, time: 0, duration: track.duration || 0 });
  let src = api.streamUrl(track.videoId);
  if (saved) {
    const local = await audioSource(track.videoId); // downloaded copy: no internet, no server needed
    if (P().current?.videoId !== track.videoId) return; // user already moved on
    if (local) src = local;
  }
  a.src = src;
  setMedia(track);
  try {
    await a.play();
  } catch (e) {
    if (e?.name === "NotAllowedError") setP({ loading: false, playing: false, error: "Press play to start" });
    // NotSupportedError / network failures also fire the <audio> "error" event, which handles them
  }
  maybeExtend();
}

function handleError() {
  errStreak += 1;
  const vid = P().current?.videoId;
  setP({ loading: false, playing: false, error: "This track would not stream — moving on" });
  if (errStreak <= 3) {
    setTimeout(() => {
      if (P().current?.videoId === vid && P().error) next(true);
    }, 1200);
  }
}

// ---------------------------------------------------------- auto-queue radio --
function extendWithRadio() {
  if (extPromise) return extPromise;
  extPromise = (async () => {
    if (!useLibrary.getState().settings.autoRadio) return 0;
    const seed = P().current;
    if (!seed) return 0;
    setP({ radioLoading: true });
    try {
      const { tracks } = await api.radio(seed.videoId, 30);
      const { history, taste } = useLibrary.getState();
      const recent = new Set(history.slice(0, 60).map((h) => h.videoId));
      const inQ = new Set(P().queue.map((q) => q.track.videoId));
      let fresh = tracks.filter((t) => !recent.has(t.videoId) && !inQ.has(t.videoId));
      if (fresh.length < 5) fresh = tracks.filter((t) => !inQ.has(t.videoId));
      // keep YouTube's vibe-order, but nudge by what this listener actually likes
      fresh = fresh
        .map((t, i) => ({ t, s: scoreTrack(taste, t) + (fresh.length - i) * 0.15 }))
        .sort((x, y) => y.s - x.s)
        .slice(0, 15)
        .map((x) => x.t);
      if (!fresh.length) return 0;
      setP({ queue: [...P().queue, ...fresh.map((t) => mk(t, { radio: true }))] });
      return fresh.length;
    } catch {
      return 0;
    } finally {
      setP({ radioLoading: false });
    }
  })().finally(() => {
    extPromise = null;
  });
  return extPromise;
}

function maybeExtend() {
  if (!navigator.onLine) return;
  const { queue, index, repeat } = P();
  if (repeat !== "all" && queue.length - index <= 2 && useLibrary.getState().settings.autoRadio) extendWithRadio();
}

// ----------------------------------------------------------------- transport --
export async function next(auto = false) {
  const { queue, index, shuffle, repeat } = P();
  if (!queue.length) return;
  let ni = -1;
  if (shuffle && queue.length > 1) {
    const pool = queue.map((_, i) => i).filter((i) => i !== index && !playedQ.has(queue[i].qid));
    if (pool.length) ni = pool[Math.floor(Math.random() * pool.length)];
    else if (repeat === "all") {
      playedQ = new Set([queue[index]?.qid]);
      const p2 = queue.map((_, i) => i).filter((i) => i !== index);
      ni = p2[Math.floor(Math.random() * p2.length)];
    }
  } else if (index + 1 < queue.length) ni = index + 1;
  else if (repeat === "all") ni = 0;

  if (ni === -1) {
    const before = queue.length;
    const added = await extendWithRadio(); // queue finished -> keep the vibe going
    if (added > 0) ni = before;
  }
  if (ni === -1) {
    if (auto) setP({ playing: false });
    return;
  }
  if (index >= 0) prevStack.push(index);
  if (prevStack.length > 100) prevStack.shift();
  await load(ni);
}

export async function prev() {
  const a = getAudio();
  if (a.currentTime > 3) {
    a.currentTime = 0;
    return;
  }
  const pi = prevStack.pop();
  if (pi !== undefined && P().queue[pi]) return load(pi);
  if (P().index > 0) return load(P().index - 1);
  a.currentTime = 0;
}

export function toggle() {
  const a = getAudio();
  if (!P().current) return;
  ensureGraph();
  if (a.paused) a.play().catch(() => {});
  else a.pause();
}

export function seek(t) {
  const a = getAudio();
  if (Number.isFinite(t)) {
    a.currentTime = Math.max(0, t);
    setP({ time: a.currentTime });
  }
}

export function setVolume(v) {
  const a = getAudio();
  a.volume = v;
  a.muted = false;
  setP({ volume: v, muted: false });
  useLibrary.getState().setSetting("volume", v);
}

export function toggleMute() {
  const a = getAudio();
  a.muted = !a.muted;
  setP({ muted: a.muted });
}

export function toggleShuffle() {
  playedQ = new Set(P().queue[P().index] ? [P().queue[P().index].qid] : []);
  setP({ shuffle: !P().shuffle });
}

export function cycleRepeat() {
  const order = ["off", "all", "one"];
  setP({ repeat: order[(order.indexOf(P().repeat) + 1) % 3] });
}

// -------------------------------------------------------------------- queue --
export function playList(tracks, start = 0) {
  if (!tracks.length) return;
  playedQ = new Set();
  prevStack = [];
  errStreak = 0;
  setP({ queue: tracks.map((t) => mk(t)) });
  load(start);
}

export function playTrack(track, context) {
  const list = context?.length ? context : [track];
  const idx = Math.max(0, list.findIndex((t) => t.videoId === track.videoId));
  playList(list, idx);
}

export function playShuffled(tracks) {
  if (!tracks.length) return;
  setP({ shuffle: true });
  playList(shuffled(tracks), 0);
}

export function enqueue(track, { next: playNext = false } = {}) {
  if (!P().queue.length) return playList([track], 0);
  const item = mk(track);
  const { queue, index } = P();
  const q = [...queue];
  q.splice(playNext ? index + 1 : q.length, 0, item);
  setP({ queue: q });
}

export function removeFromQueue(qid) {
  const { queue, index } = P();
  const i = queue.findIndex((q) => q.qid === qid);
  if (i < 0 || i === index) return;
  setP({ queue: queue.filter((q) => q.qid !== qid), index: i < index ? index - 1 : index });
}

export function reorderQueue(newQueue) {
  const cur = P().queue[P().index];
  const ni = cur ? newQueue.findIndex((q) => q.qid === cur.qid) : -1;
  setP({ queue: newQueue, index: ni });
}

export function clearUpcoming() {
  const { queue, index } = P();
  if (index < 0) return setP({ queue: [] });
  setP({ queue: [queue[index]], index: 0 });
}

export function jumpTo(i) {
  const { index } = P();
  if (index >= 0) prevStack.push(index);
  load(i);
}

export const toggleQueue = () => setP({ queueOpen: !P().queueOpen });
export const setNowPlaying = (open) => setP({ nowPlayingOpen: open });

// ------------------------------------------------------------- OS / browser --
function setMedia(track) {
  if (!("mediaSession" in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title,
    artist: track.artist,
    album: track.album || "",
    artwork: track.thumbnail ? [{ src: track.thumbnail, sizes: "512x512" }] : [],
  });
}

export function initPlayer() {
  if (initialized) return;
  initialized = true;
  const a = getAudio();
  a.volume = P().volume;

  a.addEventListener("timeupdate", () => {
    setP({ time: a.currentTime });
    const { queue, index, current } = P();
    const dur = a.duration;
    if (current && prefetchedFor !== current.videoId && Number.isFinite(dur) && dur - a.currentTime < 20) {
      prefetchedFor = current.videoId;
      const nxt = queue[index + 1];
      // warm the backend's yt-dlp cache so the next track starts instantly
      if (nxt && navigator.onLine && !useOffline.getState().items[nxt.track.videoId]) fetch(api.streamUrl(nxt.track.videoId), { headers: { Range: "bytes=0-1" } }).catch(() => {});
    }
  });
  a.addEventListener("durationchange", () => {
    if (Number.isFinite(a.duration)) setP({ duration: a.duration });
  });
  a.addEventListener("play", () => setP({ playing: true }));
  a.addEventListener("pause", () => {
    if (!a.ended) setP({ playing: false });
  });
  a.addEventListener("waiting", () => setP({ loading: true }));
  a.addEventListener("canplay", () => setP({ loading: false }));
  a.addEventListener("playing", () => {
    setP({ playing: true, loading: false, error: null });
    errStreak = 0;
    { // current track is playing: pre-download the next two so they start instantly
      const { queue, index } = P();
      warm(queue[index + 1]);
      setTimeout(() => warm(P().queue[P().index + 2]), 4000);
    }
    if (session && !session.started) {
      session.started = true;
      rec(session.kind, session.track);
      enrich(session.track);
    }
  });
  a.addEventListener("ended", () => {
    finishSession("ended");
    if (P().repeat === "one" && P().current) {
      session = { track: P().current, started: false, kind: "replay" };
      a.currentTime = 0;
      a.play().catch(() => {});
      return;
    }
    next(true);
  });
  a.addEventListener("error", () => {
    if (!a.getAttribute("src")) return;
    handleError();
  });

  if ("mediaSession" in navigator) {
    const ms = navigator.mediaSession;
    ms.setActionHandler("play", () => toggle());
    ms.setActionHandler("pause", () => toggle());
    ms.setActionHandler("previoustrack", () => prev());
    ms.setActionHandler("nexttrack", () => next());
    ms.setActionHandler("seekto", (d) => seek(d.seekTime));
  }
}
