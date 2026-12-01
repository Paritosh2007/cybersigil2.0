<div align="center">

# CYBERSIGIL

**Ad-free music streaming in a Cybersigilism skin — with a real offline mode.**

Windows app · Android app · self-hostable server

![CYBERSIGIL sigil visualizer](docs/visualizer.png)

</div>

- Search and stream the whole YouTube Music catalog with no ads and no interruptions
- **Offline Vault**: download songs, or an entire playlist / album / your likes, and play them with no connection
- A taste engine that learns from plays, skips, replays and likes and builds your Home shelves
- Beat-reactive sigil visualizer, per-track accent colours, thorn spectrum, glitch titles, cursor FX (switch off with **F**)
- Queue, shuffle/repeat, auto-radio, drag-to-reorder playlists, media keys

## Download

Grab the files from the **[Releases](../../releases/latest)** page:

| Platform | File | Notes |
|---|---|---|
| Windows 10/11 | `CYBERSIGIL-Setup-x.y.z.exe` | Everything bundled — nothing else to install |
| Android 7+ | `CYBERSIGIL-android-x.y.z.apk` | Sideload (allow "install unknown apps"). Standalone — nothing to set up |
| Docker / home server | `ghcr.io/YOUR-GITHUB-USERNAME/cybersigil` | `docker compose up -d`, see below |

> Windows SmartScreen may warn about an unsigned app: *More info → Run anyway*.

## Offline mode

1. Make a playlist (or open an album / Liked Sigils).
2. Press **Download all** — or the ⬇ on any single track. A ring shows progress; ✓ means saved.
3. Open **Offline Vault** in the sidebar to see, play or delete everything you've saved and how much space it uses.

Offline, the app switches itself to "saved sounds only": Home shows your vault, Search filters your downloads, and the
player skips anything that isn't downloaded. Cover art is saved too.

- **Windows:** files are stored in the app's data folder (`%APPDATA%\CYBERSIGIL\data\offline`).
- **Android:** songs are stored inside the app and play even with your PC off. Clearing the app's data deletes them.

## Android app

Install the APK and play — **nothing to set up**. The app contains its own streaming engine, so it does not need
your PC, a server address or an access key. The first start takes a few seconds ("Starting the engine…").
Downloaded songs are stored inside the app and play with airplane mode on. The engine updates its yt-dlp copy by
itself (when you are online), which is what keeps streaming working when YouTube changes something.

Optional (advanced): *Library → Advanced: use another server* lets the phone stream through the Windows app
(*menu → CYBERSIGIL → Phone access (Wi-Fi)…*) or a Docker server instead of its own engine.

Known limits: lock-screen / background playback depends on your Android version (audio runs in a WebView), and the APK
is large (~70 MB) because it ships Python.

## Run from source

```
cybersigil/
├── backend/    FastAPI: ytmusicapi catalog + yt-dlp audio + offline vault + optional access key
├── frontend/   React + Vite + Tailwind + framer-motion + zustand
├── desktop/    Electron shell (bundles the backend with PyInstaller for the installer)
├── mobile/     Capacitor wrapper + on-device engine (mobile/python) that produce the Android APK
└── .github/    CI + release workflows
```

**Windows (double-click):** `START-CYBERSIGIL.bat` (needs Node.js LTS and Python 3.10+; first launch installs the rest).
**macOS / Linux:** `./start.sh`.

**Development (two terminals):**
backend — `cd backend && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt && uvicorn main:app --reload --port 8000`;
frontend — `cd frontend && npm install && npm run dev` (Vite proxies `/api` to :8000).

## Building releases yourself

- **Let GitHub do it (recommended):** push the repo, then `git tag v1.2.0 && git push --tags`. The *Build & release* workflow
  builds the Windows installer and the Android APK and publishes a Release with both. *Actions → Build & release → Run workflow*
  builds without publishing. Re-run it when yt-dlp breaks so the bundled engine is fresh.
- **Locally:** `BUILD-INSTALLER.bat` (Windows `.exe`), `mobile/build-android.sh` / `BUILD-ANDROID.bat` (APK; needs JDK 17 + Android SDK).

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `CYBERSIGIL_PORT` | `8000` (desktop: `17845`) | Port |
| `CYBERSIGIL_HOST` | `127.0.0.1` | `0.0.0.0` to accept other devices |
| `CYBERSIGIL_TOKEN` | *(none)* | Access key; when set, every API call needs `?k=` / `X-CS-Key` |
| `CYBERSIGIL_DATA` | `~/.cybersigil` | Library backup, cache and the offline vault |
| `AUDIO_FORMAT` | m4a | `bestaudio` for Opus |
| `CORS_ORIGINS` | dev server | Extra allowed origins |

Keyboard: Space play/pause · ←/→ seek 5 s · Shift+←/→ prev/next · **F** cycle visual FX · Esc closes Now Playing.

## How the taste engine works

| Event | Artist weight | Tag weight |
|---|---|---|
| play | +1 | +0.6 |
| listened to the end | +2 | +1.2 |
| replay (played in last 15 plays) | +2.5 | +1.5 |
| like / unlike | +5 / −5 | +3 / −3 |
| skip (<30 s and <50 % of the track) | −1.5 | −0.9 |

Weights decay 4 % every 25 events. Shelves: Heavy Rotation, Recently Sealed, Because you liked X, Sonic Drift, Deep Cuts.
When a queue ends, a radio seeded from the current track is appended.

## Legal notice

CYBERSIGIL gets its audio through [yt-dlp](https://github.com/yt-dlp/yt-dlp) and YouTube Music's public endpoints.
**This is outside YouTube's Terms of Service**, and downloading music may infringe copyright where you live. It is
provided for personal, private use with content you are entitled to listen to; you are responsible for how you use it.
The project is not affiliated with or endorsed by YouTube, Google or any rights holder, ships no copyrighted content,
and does not host any music. Don't run a public server that serves music to other people.

## License

[MIT](LICENSE)
