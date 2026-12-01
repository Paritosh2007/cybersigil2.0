import { apiBase, withKey } from "./server";

async function get(path, params, signal) {
  const qs = params ? "?" + new URLSearchParams(params).toString() : "";
  let res;
  try {
    res = await fetch(withKey(`${apiBase()}/api${path}${qs}`), { signal });
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new Error(
      navigator.onLine === false
        ? "You're offline. Your downloaded sounds are in the Offline Vault."
        : "Cannot reach the streaming backend. Check that CYBERSIGIL's server is running."
    );
  }
  if (!res.ok) {
    let detail = "";
    try {
      detail = (await res.json()).detail || "";
    } catch {
      /* ignore */
    }
    throw new Error(detail || `Archive unreachable (HTTP ${res.status}). The streaming backend is not responding.`);
  }
  return res.json();
}

export const api = {
  search: (q, type = "songs", limit = 20, signal) => get("/search", { q, type, limit }, signal),
  radio: async (videoId, limit = 25, signal) => get(`/radio/${videoId}`, { limit }, signal),
  album: (id, signal) => get(`/album/${encodeURIComponent(id)}`, null, signal),
  artist: (id, signal) => get(`/artist/${encodeURIComponent(id)}`, null, signal),
  home: (signal) => get("/home", null, signal),
  streamUrl: (videoId) => withKey(`${apiBase()}/api/stream/${videoId}`),
  artUrl: (u) => withKey(`${apiBase()}/api/art?u=${encodeURIComponent(u)}`),
};
