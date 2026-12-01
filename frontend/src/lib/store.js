import { create } from "zustand";
import { persist } from "zustand/middleware";
import { slimTrack } from "./util";
import { applyTaste, addTag, eraTag, emptyTaste, WEIGHTS } from "./taste";

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const MAX_PLAYS = 800;
const MAX_HISTORY = 300;

// Fold one listening event into plays / history / taste.
function bump(s, track, kind) {
  const t = slimTrack(track);
  const prev = s.plays[t.videoId] || { track: t, count: 0, completes: 0, skips: 0, replays: 0, w: 0, last: 0 };
  const np = {
    ...prev,
    track: { ...prev.track, ...t, year: t.year || prev.track.year },
    last: Date.now(),
    w: prev.w + (WEIGHTS[kind] || 0),
  };
  if (kind === "play" || kind === "replay") np.count += 1;
  if (kind === "replay") np.replays += 1;
  if (kind === "complete") np.completes += 1;
  if (kind === "skip") np.skips += 1;

  const plays = { ...s.plays, [t.videoId]: np };
  const keys = Object.keys(plays);
  if (keys.length > MAX_PLAYS) {
    const liked = new Set(s.liked.map((l) => l.track.videoId));
    keys
      .filter((k) => !liked.has(k))
      .sort((a, b) => plays[a].last - plays[b].last)
      .slice(0, keys.length - MAX_PLAYS)
      .forEach((k) => delete plays[k]);
  }
  let history = s.history;
  if (kind === "play" || kind === "replay") {
    history = [{ videoId: t.videoId, at: Date.now() }, ...history].slice(0, MAX_HISTORY);
  }
  return { plays, history, taste: applyTaste(s.taste, t, kind) };
}

export const useLibrary = create(
  persist(
    (set, get) => ({
      liked: [], // [{ track, at }] newest first
      playlists: [], // [{ id, name, createdAt, tracks: [track] }]
      plays: {}, // videoId -> { track, count, completes, skips, replays, w, last }
      history: [], // [{ videoId, at }]
      taste: emptyTaste(),
      settings: { autoRadio: true, volume: 0.85 },

      isLiked: (videoId) => get().liked.some((l) => l.track.videoId === videoId),

      toggleLike: (track) =>
        set((s) => {
          const t = slimTrack(track);
          const has = s.liked.some((l) => l.track.videoId === t.videoId);
          const liked = has
            ? s.liked.filter((l) => l.track.videoId !== t.videoId)
            : [{ track: t, at: Date.now() }, ...s.liked];
          return { liked, ...bump({ ...s, liked }, t, has ? "unlike" : "like") };
        }),

      createPlaylist: (name, tracks = []) => {
        const id = uid();
        set((s) => ({
          playlists: [
            ...s.playlists,
            { id, name: (name || "").trim() || "Untitled Sigil", createdAt: Date.now(), tracks: tracks.map(slimTrack) },
          ],
        }));
        return id;
      },
      renamePlaylist: (id, name) =>
        set((s) => ({
          playlists: s.playlists.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name } : p)),
        })),
      deletePlaylist: (id) => set((s) => ({ playlists: s.playlists.filter((p) => p.id !== id) })),
      addToPlaylist: (id, track) => {
        let added = false;
        set((s) => ({
          playlists: s.playlists.map((p) => {
            if (p.id !== id || p.tracks.some((t) => t.videoId === track.videoId)) return p;
            added = true;
            return { ...p, tracks: [...p.tracks, slimTrack(track)] };
          }),
        }));
        return added;
      },
      removeFromPlaylist: (id, videoId) =>
        set((s) => ({
          playlists: s.playlists.map((p) =>
            p.id === id ? { ...p, tracks: p.tracks.filter((t) => t.videoId !== videoId) } : p
          ),
        })),
      reorderPlaylist: (id, tracks) =>
        set((s) => ({ playlists: s.playlists.map((p) => (p.id === id ? { ...p, tracks } : p)) })),

      recordEvent: (kind, track) => set((s) => bump(s, track, kind)),

      // release year is not in search results; the player back-fills it from the album page
      enrichYear: (videoId, year) =>
        set((s) => {
          const p = s.plays[videoId];
          if (!p || p.track.year || !year) return s;
          const tag = eraTag(year);
          return {
            plays: { ...s.plays, [videoId]: { ...p, track: { ...p.track, year } } },
            taste: tag ? addTag(s.taste, tag, 1.2) : s.taste,
          };
        }),

      resetTaste: () => set({ taste: emptyTaste(), plays: {}, history: [] }),
      setSetting: (key, value) => set((s) => ({ settings: { ...s.settings, [key]: value } })),
    }),
    {
      name: "cybersigil:v1",
      partialize: (s) => ({
        liked: s.liked,
        playlists: s.playlists,
        plays: s.plays,
        history: s.history,
        taste: s.taste,
        settings: s.settings,
      }),
    }
  )
);
