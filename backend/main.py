"""
CyberSigil API
--------------
Catalog / metadata : ytmusicapi (YouTube Music, unauthenticated)
Audio extraction   : yt-dlp (resolves a direct audio URL, never downloads)
Audio delivery     : /api/stream/{videoId} proxies the audio bytes with HTTP Range
                     support so the browser <audio> element can seek and the
                     Web Audio AnalyserNode gets CORS-clean data.

Run:  uvicorn main:app --reload --port 8000
"""
import asyncio
import hmac
import json
import os
import re
import shutil
import tempfile
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import httpx
import yt_dlp
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from ytmusicapi import YTMusic

# --------------------------------------------------------------------------- #
# Config
# --------------------------------------------------------------------------- #
# m4a (AAC) plays everywhere and seeks reliably. For the highest bitrate Opus
# (webm) on Chrome/Firefox/Edge, run with:  AUDIO_FORMAT="bestaudio" uvicorn ...
AUDIO_FORMAT = os.getenv("AUDIO_FORMAT", "bestaudio[ext=m4a]/bestaudio/best")
URL_TTL_SECONDS = int(os.getenv("STREAM_URL_TTL", "1500"))
# The UI is served from this same server, so CORS is only needed for the Vite dev server.
ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if o.strip()
]
# Optional shared secret for servers reachable by others (Docker / VPS / home server).
# When set, every /api call (except /api/health) needs ?k=<key> or an X-CS-Key header.
ACCESS_KEY = os.getenv("CYBERSIGIL_TOKEN", "")
# Capacitor (Android) pages are served from http(s)://localhost or capacitor://localhost.
CORS_REGEX = r"^(capacitor|ionic|https?)://(localhost|127\.0\.0\.1)(:\d+)?$"
VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
FRONTEND_DIST = Path(
    os.getenv("CYBERSIGIL_DIST") or (Path(__file__).resolve().parent.parent / "frontend" / "dist")
)
DATA_DIR = Path(os.getenv("CYBERSIGIL_DATA") or (Path.home() / ".cybersigil"))
LIBRARY_FILE = DATA_DIR / "library.json"
MAX_LIBRARY_BYTES = 25 * 1024 * 1024

APP_VERSION = "1.3.0"
ytm = YTMusic()


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.http = httpx.AsyncClient(
        timeout=httpx.Timeout(15.0, read=60.0), follow_redirects=True
    )
    yield
    await app.state.http.aclose()


app = FastAPI(title="CyberSigil API", version="1.0.0", lifespan=lifespan)
class AccessGate:
    """Pure-ASGI (does not buffer streaming responses) shared-secret check."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        if (
            ACCESS_KEY
            and scope["type"] == "http"
            and scope["method"] != "OPTIONS"
            and scope["path"].startswith("/api/")
            and scope["path"] != "/api/health"
        ):
            given = parse_qs(scope.get("query_string", b"").decode("latin-1")).get("k", [""])[0]
            if not given:
                given = dict(scope["headers"]).get(b"x-cs-key", b"").decode("latin-1")
            if not hmac.compare_digest(given.encode(), ACCESS_KEY.encode()):
                await JSONResponse({"detail": "Access key required or wrong"}, status_code=401)(scope, receive, send)
                return
        await self.inner(scope, receive, send)


app.add_middleware(AccessGate)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_origin_regex=CORS_REGEX,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Range", "Accept-Ranges", "Content-Length", "Content-Type"],
)


# --------------------------------------------------------------------------- #
# Normalisers: turn the many ytmusicapi shapes into one compact track shape
# --------------------------------------------------------------------------- #
def _thumb(thumbs, size: int = 544) -> str:
    if not thumbs:
        return ""
    t = thumbs[-1] if isinstance(thumbs, list) else thumbs
    url = t.get("url", "") if isinstance(t, dict) else str(t)
    if "googleusercontent.com" in url or "ggpht.com" in url:
        url = re.sub(r"=w\d+-h\d+.*$", f"=w{size}-h{size}-l90-rj", url)
    return url


def _parse_len(txt) -> int:
    if not txt:
        return 0
    try:
        parts = [int(p) for p in str(txt).split(":")]
    except ValueError:
        return 0
    total = 0
    for p in parts:
        total = total * 60 + p
    return total


def _duration(item: dict) -> int:
    secs = item.get("duration_seconds")
    if secs:
        return int(secs)
    return _parse_len(item.get("duration") or item.get("length"))


def norm_track(item: dict, fallback_thumb: str = "") -> dict | None:
    vid = item.get("videoId")
    if not vid:
        return None
    raw_artists = item.get("artists")
    if not raw_artists and item.get("author"):
        raw_artists = [{"name": item["author"], "id": None}]
    artists = [
        {"name": a.get("name", ""), "id": a.get("id")}
        for a in (raw_artists or [])
        if isinstance(a, dict) and a.get("name")
    ]
    album = item.get("album")
    album_name = album.get("name") if isinstance(album, dict) else (album or None)
    album_id = album.get("id") if isinstance(album, dict) else None
    thumb = _thumb(item.get("thumbnails") or item.get("thumbnail")) or fallback_thumb
    return {
        "videoId": vid,
        "title": item.get("title", ""),
        "artists": artists,
        "artist": ", ".join(a["name"] for a in artists),
        "album": album_name,
        "albumId": album_id,
        "duration": _duration(item),
        "thumbnail": thumb,
        "year": item.get("year"),
        "explicit": bool(item.get("isExplicit")),
    }


def norm_album(item: dict, default_artist: str = "") -> dict:
    artists = item.get("artists") or []
    artist = ", ".join(a.get("name", "") for a in artists if isinstance(a, dict)) or default_artist
    return {
        "kind": "album",
        "browseId": item.get("browseId"),
        "title": item.get("title", ""),
        "artist": artist,
        "year": item.get("year"),
        "thumbnail": _thumb(item.get("thumbnails")),
        "albumType": item.get("type"),
    }


def norm_artist(item: dict) -> dict:
    return {
        "kind": "artist",
        "browseId": item.get("browseId"),
        "name": item.get("artist") or item.get("title") or "",
        "thumbnail": _thumb(item.get("thumbnails")),
    }


def _check_id(video_id: str) -> None:
    if not VIDEO_ID_RE.match(video_id):
        raise HTTPException(400, "Invalid video id")


# --------------------------------------------------------------------------- #
# Catalog endpoints
# --------------------------------------------------------------------------- #
@app.get("/api/health")
def health(request: Request):
    host = request.client.host if request.client else ""
    # "local" = the UI and this server share a machine: downloads are kept on disk here.
    # Otherwise (phone -> home server) the app keeps downloads inside the app itself.
    return {"ok": True, "local": host in ("127.0.0.1", "::1", "localhost"), "auth": bool(ACCESS_KEY), "version": APP_VERSION}


@app.get("/api/search")
def search(
    q: str = Query(..., min_length=1),
    type: str = Query("songs", pattern="^(songs|albums|artists)$"),
    limit: int = Query(20, ge=1, le=50),
):
    try:
        raw = ytm.search(q, filter=type, limit=limit, ignore_spelling=True)
    except Exception as exc:  # network / parsing problems upstream
        raise HTTPException(502, f"YouTube Music search failed: {exc}")
    if type == "songs":
        results = [t for t in (norm_track(r) for r in raw) if t]
    elif type == "albums":
        results = [norm_album(r) for r in raw if r.get("browseId")]
    else:
        results = [norm_artist(r) for r in raw if r.get("browseId")]
    return {"query": q, "type": type, "results": results}


@app.get("/api/radio/{video_id}")
def radio(video_id: str, limit: int = Query(25, ge=5, le=50)):
    """Tracks that sound like `video_id` (YouTube Music's own radio)."""
    _check_id(video_id)
    try:
        data = ytm.get_watch_playlist(videoId=video_id, radio=True, limit=limit)
    except Exception as exc:
        raise HTTPException(502, f"Radio lookup failed: {exc}")
    tracks = [norm_track(t) for t in data.get("tracks", [])]
    tracks = [t for t in tracks if t and t["videoId"] != video_id]
    return {"seed": video_id, "tracks": tracks}


@app.get("/api/album/{browse_id}")
def album(browse_id: str):
    try:
        a = ytm.get_album(browse_id)
    except Exception as exc:
        raise HTTPException(502, f"Album lookup failed: {exc}")
    thumb = _thumb(a.get("thumbnails"))
    artists = a.get("artists") or []
    artist = ", ".join(x.get("name", "") for x in artists if isinstance(x, dict))
    tracks = []
    for t in a.get("tracks", []):
        if not t.get("videoId"):
            continue
        item = {**t, "album": {"name": a.get("title", ""), "id": browse_id}, "year": a.get("year")}
        nt = norm_track(item, fallback_thumb=thumb)
        if nt:
            tracks.append(nt)
    return {
        "kind": "album",
        "browseId": browse_id,
        "title": a.get("title", ""),
        "artist": artist,
        "year": a.get("year"),
        "thumbnail": thumb,
        "tracks": tracks,
    }


@app.get("/api/artist/{channel_id}")
def artist(channel_id: str):
    try:
        a = ytm.get_artist(channel_id)
    except Exception as exc:
        raise HTTPException(502, f"Artist lookup failed: {exc}")
    name = a.get("name", "")
    songs = [norm_track(s) for s in (a.get("songs") or {}).get("results", [])]
    albums = []
    for section in ("albums", "singles"):
        for x in (a.get(section) or {}).get("results", []):
            if x.get("browseId"):
                albums.append(norm_album(x, default_artist=name))
    return {
        "kind": "artist",
        "browseId": channel_id,
        "name": name,
        "description": a.get("description") or "",
        "thumbnail": _thumb(a.get("thumbnails")),
        "songs": [s for s in songs if s],
        "albums": albums,
    }


@app.get("/api/home")
def home():
    """Cold-start shelves (used before there is any taste data)."""
    try:
        raw = ytm.get_home(limit=4)
    except Exception:
        return {"shelves": []}
    shelves = []
    for shelf in raw:
        tracks, albums = [], []
        for c in shelf.get("contents", []) or []:
            if not isinstance(c, dict):
                continue
            if c.get("videoId"):
                t = norm_track(c)
                if t:
                    tracks.append(t)
            elif str(c.get("browseId", "")).startswith("MPRE"):
                albums.append(norm_album(c))
        if tracks or albums:
            shelves.append({"title": shelf.get("title", ""), "tracks": tracks, "albums": albums})
    return {"shelves": shelves}


# --------------------------------------------------------------------------- #
# Audio: download the track with yt-dlp's own downloader (it knows how to keep YouTube
# happy), cache it briefly on disk, and serve it from there with full Range support.
# Proxying YouTube's signed URLs ourselves gets refused after the first megabyte.
# --------------------------------------------------------------------------- #
CACHE_DIR = DATA_DIR / "cache"
CACHE_KEEP = 40
_RANGE_RE = re.compile(r"^bytes=(\d*)-(\d*)$")
MEDIA_TYPES = {".m4a": "audio/mp4", ".mp4": "audio/mp4", ".webm": "audio/webm", ".opus": "audio/ogg",
               ".ogg": "audio/ogg", ".mp3": "audio/mpeg"}
# YouTube only serves some "player clients"; try several and remember what worked.
CLIENT_SETS: list = [["android_vr"], None, ["tv"], ["web_safari"], ["ios"], ["mweb"], ["web_embedded"]]
_good_clients: list = [0]  # android_vr is the one that works for most tracks: try it first


def _log(msg: str) -> None:
    print(f"[cybersigil] {msg}", flush=True)


def _js_runtimes() -> dict:
    """YouTube needs a JavaScript runtime for yt-dlp's signature solving. Use deno / node if
    installed; the desktop shell can also pass its own binary through CYBERSIGIL_NODE."""
    rt: dict = {}
    for name in ("deno", "node"):
        path = shutil.which(name)
        if path:
            rt[name] = {"path": path}
    embedded = os.getenv("CYBERSIGIL_NODE")
    if embedded and "node" not in rt and os.path.exists(embedded):
        rt["node"] = {"path": embedded}
    return rt


JS_RUNTIMES = _js_runtimes()


class Job:
    """One track being downloaded by yt-dlp in a background thread. The HTTP handler streams
    the growing file to the player while this is still running."""

    def __init__(self) -> None:
        self.path: Path | None = None
        self.total: int | None = None  # exact size in bytes, once yt-dlp knows it
        self.done = False
        self.error: str | None = None


_jobs: dict[str, Job] = {}
_jobs_lock = threading.Lock()
_dl_slots = threading.Semaphore(4)  # at most 4 downloads at once (current + prefetch)


def _download_with(video_id: str, clients, job: Job) -> Path:
    def hook(d):
        if d.get("status") == "downloading":
            job.path = Path(d.get("tmpfilename") or d.get("filename"))
            if d.get("total_bytes"):
                job.total = int(d["total_bytes"])

    opts = {
        "format": AUDIO_FORMAT,
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "outtmpl": str(CACHE_DIR / "%(id)s.%(ext)s"),
        "socket_timeout": 20,
        "retries": 5,
        "fragment_retries": 5,
        "extractor_retries": 2,
        "nopart": True,  # write straight to the final name so it can be read while it grows
        "overwrites": True,
        "noprogress": True,
        "progress_hooks": [hook],
    }
    if JS_RUNTIMES:
        opts["js_runtimes"] = JS_RUNTIMES  # ignored by yt-dlp builds that predate the option
    if clients:
        opts["extractor_args"] = {"youtube": {"player_client": clients}}
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(f"https://music.youtube.com/watch?v={video_id}", download=True)
    for d in info.get("requested_downloads") or []:
        fp = d.get("filepath")
        if fp and Path(fp).exists():
            return Path(fp)
    if job.path and job.path.exists():
        return job.path
    raise RuntimeError("download finished but no file was produced")


def _run_job(video_id: str, job: Job) -> None:
    with _dl_slots:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        order = list(_good_clients) + [i for i in range(len(CLIENT_SETS)) if i not in _good_clients]
        last_err = None
        for idx in order:
            clients = CLIENT_SETS[idx]
            name = ",".join(clients) if clients else "default"
            t0 = time.time()
            job.path, job.total = None, None
            try:
                path = _download_with(video_id, clients, job)
                job.path = path
                job.total = path.stat().st_size
                job.done = True
                _log(f"{video_id} client={name}: {job.total // 1024} KB in {time.time() - t0:.1f}s")
                if idx in _good_clients:
                    _good_clients.remove(idx)
                _good_clients.insert(0, idx)
                _trim_cache()
                return
            except Exception as exc:
                last_err = exc
                _log(f"{video_id} client={name}: failed: {str(exc)[:220]}")
        job.error = f"no working audio source ({last_err})"
        if job.path:
            try:
                job.path.unlink()
            except OSError:
                pass


def start_job(video_id: str) -> Job:
    with _jobs_lock:
        job = _jobs.get(video_id)
        if job and not job.error and (not job.done or (job.path and job.path.exists())):
            return job
        job = Job()
        _jobs[video_id] = job
    threading.Thread(target=_run_job, args=(video_id, job), daemon=True).start()
    return job


def _trim_cache() -> None:
    with _jobs_lock:
        finished = [(vid, j) for vid, j in _jobs.items() if j.done and j.path]
        if len(finished) <= CACHE_KEEP:
            return
        finished.sort(key=lambda x: x[1].path.stat().st_mtime if x[1].path.exists() else 0, reverse=True)
        for vid, j in finished[CACHE_KEEP:]:
            try:
                j.path.unlink()
            except OSError:
                pass
            _jobs.pop(vid, None)


def _wipe_cache() -> None:
    shutil.rmtree(CACHE_DIR, ignore_errors=True)


_wipe_cache()  # leftovers from a previous run may be partial downloads


def _media_type(path: Path) -> str:
    return MEDIA_TYPES.get(path.suffix.lower(), "audio/mp4")


@app.get("/api/stream/{video_id}")
async def stream(video_id: str, request: Request):
    _check_id(video_id)
    rng = request.headers.get("range", "")
    job = start_job(video_id)

    # The UI warms tracks with a tiny ranged request: start the download, answer immediately.
    if rng.replace(" ", "") in ("bytes=0-1", "bytes=0-0") and not job.done:
        return Response(status_code=204)

    # wait until yt-dlp knows the file name and exact size (or the download is already complete)
    deadline = time.time() + 45
    while not job.done and not job.error and not (job.path and job.total):
        if time.time() > deadline:
            raise HTTPException(504, "Timed out waiting for the audio")
        await asyncio.sleep(0.03)
    if job.error:
        raise HTTPException(502, f"Could not get audio: {job.error}")

    path, ctype = job.path, _media_type(job.path)
    if job.done:
        return FileResponse(path, media_type=ctype, headers={"Cache-Control": "private, max-age=3600"})

    # Still downloading: stream the growing file with the exact length, so the player can start now.
    total = job.total
    m = _RANGE_RE.match(rng)
    start = int(m.group(1)) if m and m.group(1) else 0
    end = min(int(m.group(2)), total - 1) if m and m.group(2) else total - 1
    if start >= total or start > end:
        raise HTTPException(416, "Range not satisfiable")
    headers = {
        "content-type": ctype,
        "accept-ranges": "bytes",
        "content-length": str(end - start + 1),
        "cache-control": "no-store",
    }
    if m:
        headers["content-range"] = f"bytes {start}-{end}/{total}"

    async def body():
        pos = start
        try:
            with open(path, "rb") as fh:
                while pos <= end:
                    avail = os.path.getsize(path) - pos
                    if avail > 0:
                        fh.seek(pos)
                        chunk = fh.read(min(262144, avail, end - pos + 1))
                        if chunk:
                            pos += len(chunk)
                            yield chunk
                            continue
                    if job.error or (job.done and avail <= 0):
                        break
                    await asyncio.sleep(0.04)
        except (OSError, asyncio.CancelledError):
            pass

    return StreamingResponse(body(), status_code=206 if m else 200, headers=headers)


# --------------------------------------------------------------------------- #
# Thumbnail proxy: lets the app store cover art for offline use (cross-origin images
# cannot be read back by the browser, this same-origin copy can).
# --------------------------------------------------------------------------- #
ART_HOSTS = ("googleusercontent.com", "ggpht.com", "ytimg.com", "gstatic.com")


def _art_ok(url: str) -> bool:
    try:
        u = urlparse(url)
    except ValueError:
        return False
    host = (u.hostname or "").lower()
    return u.scheme in ("http", "https") and any(host == h or host.endswith("." + h) for h in ART_HOSTS)


@app.get("/api/art")
async def art(u: str = Query(..., max_length=600)):
    if not _art_ok(u):
        raise HTTPException(400, "Unsupported image host")
    try:
        r = await app.state.http.get(u)
    except httpx.HTTPError:
        raise HTTPException(502, "Could not fetch image")
    if r.status_code != 200:
        raise HTTPException(502, "Could not fetch image")
    return Response(r.content, media_type=r.headers.get("content-type", "image/jpeg"),
                    headers={"Cache-Control": "public, max-age=604800"})


# --------------------------------------------------------------------------- #
# Offline vault (server side). Used when the UI runs on the same machine as this server
# (the desktop app): tracks are kept as real files in DATA_DIR/offline, independent of the
# browser profile. Phones keep their downloads inside the app instead (see lib/offline.js).
# --------------------------------------------------------------------------- #
OFFLINE_DIR = DATA_DIR / "offline"
OFFLINE_INDEX = OFFLINE_DIR / "index.json"
_off_lock = threading.Lock()
_off_status: dict[str, dict] = {}
_TRACK_KEYS = ("videoId", "title", "artists", "artist", "album", "albumId", "duration", "thumbnail", "year", "explicit")


def _off_load() -> dict:
    try:
        data = json.loads(OFFLINE_INDEX.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _off_save(idx: dict) -> None:
    OFFLINE_DIR.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=OFFLINE_DIR, suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(idx, fh)
    os.replace(tmp, OFFLINE_INDEX)


def _off_worker(video_id: str, track: dict) -> None:
    st = _off_status[video_id]
    try:
        job = start_job(video_id)
        while not job.done and not job.error:
            st["got"] = job.path.stat().st_size if job.path and job.path.exists() else 0
            st["total"] = job.total or 0
            time.sleep(0.25)
        if job.error:
            raise RuntimeError(job.error)
        OFFLINE_DIR.mkdir(parents=True, exist_ok=True)
        dest = OFFLINE_DIR / f"{video_id}{job.path.suffix}"
        shutil.copyfile(job.path, dest)
        art_ext = ""
        thumb = track.get("thumbnail") or ""
        if thumb and _art_ok(thumb):
            try:
                r = httpx.get(thumb, timeout=15, follow_redirects=True)
                if r.status_code == 200 and r.content:
                    (OFFLINE_DIR / f"{video_id}.jpg").write_bytes(r.content)
                    art_ext = "jpg"
            except httpx.HTTPError:
                pass
        size = dest.stat().st_size
        with _off_lock:
            idx = _off_load()
            idx[video_id] = {"track": track, "file": dest.name, "art": art_ext,
                             "size": size, "at": int(time.time() * 1000)}
            _off_save(idx)
        st.update(state="done", got=size, total=size)
        _log(f"offline: saved {video_id} ({size // 1024} KB)")
    except Exception as exc:  # noqa: BLE001
        st.update(state="error", error=str(exc)[:200])
        _log(f"offline: {video_id} failed: {str(exc)[:200]}")


@app.get("/api/offline")
def offline_list():
    with _off_lock:
        idx = _off_load()
    items = [
        {"videoId": vid, "track": e.get("track", {}), "size": e.get("size", 0), "at": e.get("at", 0),
         "hasArt": bool(e.get("art"))}
        for vid, e in idx.items()
        if (OFFLINE_DIR / e.get("file", "")).exists()
    ]
    return {"items": items}


@app.post("/api/offline/{video_id}")
async def offline_add(video_id: str, request: Request):
    _check_id(video_id)
    try:
        body = await request.json()
    except ValueError:
        body = {}
    track = {k: body.get(k) for k in _TRACK_KEYS if isinstance(body, dict) and k in body}
    track["videoId"] = video_id
    with _off_lock:
        if video_id in _off_load():
            return {"state": "done"}
    cur = _off_status.get(video_id)
    if cur and cur.get("state") == "downloading":
        return cur
    _off_status[video_id] = {"state": "downloading", "got": 0, "total": 0}
    threading.Thread(target=_off_worker, args=(video_id, track), daemon=True).start()
    return _off_status[video_id]


@app.get("/api/offline/status/{video_id}")
def offline_status(video_id: str):
    _check_id(video_id)
    return _off_status.get(video_id) or {"state": "none"}


def _off_entry(video_id: str) -> dict:
    _check_id(video_id)
    with _off_lock:
        e = _off_load().get(video_id)
    if not e:
        raise HTTPException(404, "Not saved offline")
    return e


@app.get("/api/offline/file/{video_id}")
def offline_file(video_id: str):
    e = _off_entry(video_id)
    path = OFFLINE_DIR / e["file"]
    if not path.exists():
        raise HTTPException(404, "File missing")
    return FileResponse(path, media_type=_media_type(path))


@app.get("/api/offline/art/{video_id}")
def offline_art(video_id: str):
    e = _off_entry(video_id)
    path = OFFLINE_DIR / f"{video_id}.{e.get('art') or 'jpg'}"
    if not path.exists():
        raise HTTPException(404, "No art")
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=604800"})


def _off_delete_files(video_id: str, e: dict) -> None:
    for name in (e.get("file"), f"{video_id}.{e.get('art') or 'jpg'}"):
        if name:
            try:
                (OFFLINE_DIR / name).unlink()
            except OSError:
                pass
    _off_status.pop(video_id, None)


@app.delete("/api/offline/{video_id}")
def offline_remove(video_id: str):
    _check_id(video_id)
    with _off_lock:
        idx = _off_load()
        e = idx.pop(video_id, None)
        if e:
            _off_delete_files(video_id, e)
            _off_save(idx)
    return {"ok": True}


@app.delete("/api/offline")
def offline_clear():
    with _off_lock:
        for vid, e in _off_load().items():
            _off_delete_files(vid, e)
        _off_save({})
    return {"ok": True}


# --------------------------------------------------------------------------- #
# Library backup: the UI keeps likes / playlists in localStorage; this mirrors them to a
# file so they survive a cleared cache or a change of port.
# --------------------------------------------------------------------------- #
@app.get("/api/library")
def get_library():
    try:
        return json.loads(LIBRARY_FILE.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except (OSError, ValueError):
        return {}


@app.put("/api/library")
async def put_library(request: Request):
    raw = await request.body()
    if len(raw) > MAX_LIBRARY_BYTES:
        raise HTTPException(413, "Library too large")
    try:
        data = json.loads(raw)
    except ValueError:
        raise HTTPException(400, "Invalid JSON")
    if not isinstance(data, dict):
        raise HTTPException(400, "Expected an object")
    try:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=DATA_DIR, suffix=".tmp")
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(data, fh)
        os.replace(tmp, LIBRARY_FILE)  # atomic: never leaves a half-written file
    except OSError as exc:
        raise HTTPException(500, f"Could not save library: {exc}")
    return {"ok": True}


# --------------------------------------------------------------------------- #
# Optional: serve the built frontend (npm run build) from the same port
# --------------------------------------------------------------------------- #
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")


if __name__ == "__main__":  # `python main.py` and the PyInstaller-frozen build
    import uvicorn

    uvicorn.run(
        app,
        host=os.getenv("CYBERSIGIL_HOST", "127.0.0.1"),  # 0.0.0.0 to serve your phone / LAN / Docker
        port=int(os.getenv("CYBERSIGIL_PORT", "8000")),
        log_level="warning",
        loop="asyncio",
        http="h11",
        ws="none",
    )
