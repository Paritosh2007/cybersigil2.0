// Offline vault: save songs so they play with no internet.
//
//  mode "server" : UI and server share a machine (desktop app). The server keeps real files in
//                  its data folder (survives browser-profile resets and port changes).
//  mode "local"  : phone / remote server. The whole song + cover art are stored INSIDE the app
//                  (IndexedDB blobs), so they play with the server switched off, even in a tunnel.
import { create } from "zustand";
import { api } from "./api";
import { apiBase, withKey, isSameOriginLocal } from "./server";
import { slimTrack } from "./util";

const mode = isSameOriginLocal() ? "server" : "local";
const MAX_PARALLEL = 2;

export const useOffline = create(() => ({
  mode,
  ready: false,
  online: typeof navigator === "undefined" ? true : navigator.onLine,
  items: {}, // videoId -> { track, size, at }
  artByThumb: {}, // remote thumbnail url -> locally stored url
  jobs: {}, // videoId -> { state: "queued" | "downloading" | "error", pct, error }
}));
const S = () => useOffline.getState();
const set = (p) => useOffline.setState(p);

// ------------------------------------------------------------------ IndexedDB --
let dbp = null;
const db = () =>
  (dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open("cybersigil-offline", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("tracks", { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
async function idb(kind, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction("tracks", kind);
    const req = fn(t.objectStore("tracks"));
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error("Storage full or blocked"));
  });
}
const idbAll = () => idb("readonly", (s) => s.getAll());
const idbGet = (id) => idb("readonly", (s) => s.get(id));
const idbPut = (rec) => idb("readwrite", (s) => s.put(rec));
const idbDel = (id) => idb("readwrite", (s) => s.delete(id));
const idbClear = () => idb("readwrite", (s) => s.clear());

// ------------------------------------------------------------------- helpers --
const localArt = new Map(); // videoId -> object URL (local mode)
const putItem = (id, entry, artUrl) => {
  const st = S();
  set({
    items: { ...st.items, [id]: entry },
    artByThumb: artUrl && entry.track.thumbnail ? { ...st.artByThumb, [entry.track.thumbnail]: artUrl } : st.artByThumb,
  });
};
const dropItem = (id) => {
  const st = S();
  const { [id]: gone, ...rest } = st.items;
  const art = { ...st.artByThumb };
  if (gone?.track?.thumbnail) delete art[gone.track.thumbnail];
  set({ items: rest, artByThumb: art });
  if (localArt.has(id)) {
    URL.revokeObjectURL(localArt.get(id));
    localArt.delete(id);
  }
};
const setJob = (id, job) => {
  const jobs = { ...S().jobs };
  if (job) jobs[id] = job;
  else delete jobs[id];
  set({ jobs });
};
const serverArt = (id) => withKey(`${apiBase()}/api/offline/art/${id}`);

async function refresh() {
  const items = {};
  const artByThumb = {};
  if (mode === "server") {
    const res = await fetch(withKey(`${apiBase()}/api/offline`));
    if (res.ok) {
      for (const it of (await res.json()).items) {
        items[it.videoId] = { track: slimTrack(it.track), size: it.size, at: it.at };
        if (it.hasArt && it.track.thumbnail) artByThumb[it.track.thumbnail] = serverArt(it.videoId);
      }
    }
  } else {
    for (const rec of await idbAll()) {
      items[rec.id] = { track: rec.track, size: rec.size, at: rec.at };
      if (rec.art && rec.track.thumbnail) {
        const url = URL.createObjectURL(rec.art);
        localArt.set(rec.id, url);
        artByThumb[rec.track.thumbnail] = url;
      }
    }
  }
  set({ items, artByThumb });
}

export async function initOffline() {
  window.addEventListener("online", () => set({ online: true }));
  window.addEventListener("offline", () => set({ online: false }));
  try {
    await refresh();
  } catch {
    /* server not up yet: the vault simply shows empty until the next refresh */
  }
  set({ ready: true });
}
export const refreshOffline = () => refresh().catch(() => {});

// ----------------------------------------------------------------- downloading --
const queue = [];
let active = 0;
function pump() {
  while (active < MAX_PARALLEL && queue.length) {
    const t = queue.shift();
    active++;
    run(t)
      .catch((e) => setJob(t.videoId, { state: "error", pct: 0, error: e?.message || "Download failed" }))
      .finally(() => {
        active--;
        pump();
      });
  }
}

async function runServer(t) {
  const id = t.videoId;
  const r = await fetch(withKey(`${apiBase()}/api/offline/${id}`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(t),
  });
  if (!r.ok) throw new Error(`Server refused (HTTP ${r.status})`);
  for (;;) {
    await new Promise((res) => setTimeout(res, 600));
    const st = await (await fetch(withKey(`${apiBase()}/api/offline/status/${id}`))).json();
    if (st.state === "done") break;
    if (st.state === "error") throw new Error(st.error || "Download failed");
    if (st.state === "none") throw new Error("Server lost the job");
    setJob(id, { state: "downloading", pct: st.total ? st.got / st.total : 0 });
  }
  const list = await (await fetch(withKey(`${apiBase()}/api/offline`))).json();
  const it = list.items.find((x) => x.videoId === id);
  putItem(id, { track: t, size: it?.size || 0, at: it?.at || Date.now() }, it?.hasArt && t.thumbnail ? serverArt(id) : null);
}

async function runLocal(t) {
  const id = t.videoId;
  navigator.storage?.persist?.(); // ask the OS not to evict the vault under storage pressure
  const res = await fetch(api.streamUrl(id));
  if (!res.ok) throw new Error(`Server answered HTTP ${res.status}`);
  const total = Number(res.headers.get("content-length")) || 0;
  const type = res.headers.get("content-type") || "audio/mp4";
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    setJob(id, { state: "downloading", pct: total ? got / total : 0 });
  }
  if (!got) throw new Error("Empty download");
  const audio = new Blob(chunks, { type });
  let art = null;
  if (t.thumbnail) {
    try {
      const ar = await fetch(api.artUrl(t.thumbnail));
      if (ar.ok) art = await ar.blob();
    } catch {
      /* cover art is optional */
    }
  }
  const at = Date.now();
  await idbPut({ id, track: t, audio, art, size: audio.size, at });
  let artUrl = null;
  if (art) {
    artUrl = URL.createObjectURL(art);
    localArt.set(id, artUrl);
  }
  putItem(id, { track: t, size: audio.size, at }, artUrl);
}

async function run(t) {
  setJob(t.videoId, { state: "downloading", pct: 0 });
  if (mode === "server") await runServer(t);
  else await runLocal(t);
  setJob(t.videoId, null);
}

export function downloadTrack(track) {
  const t = slimTrack(track);
  const st = S();
  if (!t.videoId || st.items[t.videoId]) return;
  if (st.jobs[t.videoId] && st.jobs[t.videoId].state !== "error") return;
  setJob(t.videoId, { state: "queued", pct: 0 });
  queue.push(t);
  pump();
}
export function downloadMany(tracks) {
  const seen = new Set();
  for (const t of tracks) {
    if (t?.videoId && !seen.has(t.videoId)) {
      seen.add(t.videoId);
      downloadTrack(t);
    }
  }
}

export async function removeTrack(videoId) {
  try {
    if (mode === "server") await fetch(withKey(`${apiBase()}/api/offline/${videoId}`), { method: "DELETE" });
    else await idbDel(videoId);
  } catch {
    /* ignore */
  }
  dropItem(videoId);
}
export async function removeAll() {
  try {
    if (mode === "server") await fetch(withKey(`${apiBase()}/api/offline`), { method: "DELETE" });
    else await idbClear();
  } catch {
    /* ignore */
  }
  localArt.forEach((u) => URL.revokeObjectURL(u));
  localArt.clear();
  set({ items: {}, artByThumb: {} });
}

// ------------------------------------------------------------------- playback --
let objUrl = null;
// URL for the <audio> element, or null if the track isn't saved
export async function audioSource(videoId) {
  if (!S().items[videoId]) return null;
  if (mode === "server") return withKey(`${apiBase()}/api/offline/file/${videoId}`);
  const rec = await idbGet(videoId);
  if (!rec) return null;
  if (objUrl) URL.revokeObjectURL(objUrl);
  objUrl = URL.createObjectURL(rec.audio);
  return objUrl;
}

export const isSaved = (id) => !!S().items[id];
export const totalBytes = (items) => Object.values(items).reduce((n, i) => n + (i.size || 0), 0);
export function fmtBytes(n) {
  if (!n) return "0 MB";
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}
