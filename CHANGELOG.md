# Changelog

## 1.3.0
- **The Android app is now fully standalone.** The streaming engine (Python + yt-dlp + ytmusicapi) runs inside the
  app, so there is no PC, no server address and no access key to set up: install the APK and play.
  Downloads are stored in the app's private storage. The engine fetches newer yt-dlp builds by itself.
- Connecting the phone to a Windows PC / Docker server is now optional (Library → Advanced).
- Fixed a harmless resize error when the sigil left the screen.

## 1.2.1
- **Android app now has its own phone interface**: bottom tab bar (Sanctum / Search / Library / Vault), mini player,
  full-screen player with big touch controls, a "⋯" sheet on every track (play next, queue, playlist, download…),
  a Library page (liked, playlists, settings), hardware back button support, safe-area / dark status bar, portrait lock.
- Touch fixes: buttons that only appeared on mouse-hover are reachable on phones; no card tilt jitter while scrolling.
- Phones default to the lighter FX level. The Windows interface is unchanged.
- Android builds are signed with a fixed key so new versions install over old ones.

## 1.2.0
- **Offline Vault**: download single tracks, or a whole playlist / album / Liked Sigils with one button, and play them
  with no internet. Saved cover art, offline search of your downloads, auto-skip of non-downloaded tracks when offline.
- **Android app** (APK) with the UI bundled; connects to your own CYBERSIGIL server, downloads live on the phone.
- **Phone access** switch in the Windows app (Wi-Fi, protected by a random access key).
- **Self-hosting**: Dockerfile + docker-compose, optional `CYBERSIGIL_TOKEN` access key, `CYBERSIGIL_HOST`.
- Visual overhaul (v9): per-track accent colours, beat-reactive sigil, thorn spectrum, glitch titles, cursor FX,
  and a large performance pass (no backdrop-filter / canvas shadowBlur, memoised waveform, O(1) like lookups).
- GitHub Actions: one workflow builds the Windows installer + Android APK and publishes a Release on a version tag.
