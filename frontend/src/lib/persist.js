// Mirrors the library (likes, playlists, taste) to the backend as a JSON file.
// localStorage is keyed by origin (incl. port), so without this a port change or a cleared
// cache would wipe everything. Restore runs BEFORE the store module is imported.
import { isSameOriginLocal, withKey, apiBase } from "./server";

const KEY = "cybersigil:v1";
// Only mirrored when UI and server are one machine (desktop app). A shared / remote server
// must never overwrite somebody else's library.
const enabled = () => isSameOriginLocal();

export async function restoreLibrary() {
  try {
    if (!enabled() || localStorage.getItem(KEY)) return;
    const res = await fetch(withKey(`${apiBase()}/api/library`));
    if (!res.ok) return;
    const saved = await res.json();
    if (saved && saved.state) localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    /* backend not up yet or storage blocked: start fresh */
  }
}

export function startBackup(useLibrary) {
  let timer = null;
  const push = () => {
    try {
      if (!enabled()) return;
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      fetch(withKey(`${apiBase()}/api/library`), { method: "PUT", headers: { "Content-Type": "application/json" }, body: raw }).catch(() => {});
    } catch {
      /* ignore */
    }
  };
  useLibrary.subscribe(() => {
    clearTimeout(timer);
    timer = setTimeout(push, 1500);
  });
  window.addEventListener("beforeunload", push);
}
