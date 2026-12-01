"""CYBERSIGIL on-device engine (Android).

The Android app has no PC and no server behind it: this file runs INSIDE the app (via Chaquopy)
and exposes the exact same HTTP API as backend/main.py on 127.0.0.1, so the interface is identical
on Windows and on the phone. Standard library only for the web layer (no FastAPI / pydantic, which
need compiled wheels); ytmusicapi + yt-dlp are pure Python.

Keep the catalogue / download logic in step with backend/main.py.
"""
import json
import os
import re
import shutil
import sys
import tempfile
import threading
import time
import traceback
import urllib.request
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

APP_VERSION = "1.3.0"
PORT = int(os.environ.get("CYBERSIGIL_PORT", "17846"))
DATA_DIR = Path(os.environ.get("CYBERSIGIL_DATA") or (Path.home() / ".cybersigil"))
CACHE_DIR = DATA_DIR / "cache"
LIBRARY_FILE = DATA_DIR / "library.json"
OFFLINE_DIR = DATA_DIR / "offline"
OFFLINE_INDEX = OFFLINE_DIR / "index.json"
YTDLP_DIR = DATA_DIR / "ytdlp"
YTDLP_ZIP = YTDLP_DIR / "yt-dlp"
MAX_LIBRARY_BYTES = 25 * 1024 * 1024
AUDIO_FORMAT = os.environ.get("AUDIO_FORMAT", "bestaudio[ext=m4a]/bestaudio/best")
VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
CACHE_KEEP = 25
MEDIA_TYPES = {".m4a": "audio/mp4", ".mp4": "audio/mp4", ".webm": "audio/webm", ".opus": "audio/ogg",
               ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav"}
CLIENT_SETS = [["android_vr"], None, ["tv"], ["web_safari"], ["ios"], ["mweb"], ["web_embedded"]]
_good_clients = [0]
ART_HOSTS = ("googleusercontent.com", "ggpht.com", "ytimg.com", "gstatic.com")
_RANGE_RE = re.compile(r"^bytes=(\d*)-(\d*)$")

# set by the loader thread once the heavy imports are done
yt_dlp = None
ytm = None
READY = False
ENGINE_ERROR = None
YTDLP_VERSION = ""


class ApiError(Exception):
    def __init__(self, status, detail):
        super().__init__(detail)
        self.status, self.detail = status, detail


def _log(msg):
    line = f"[cybersigil] {msg}"
    print(line, flush=True)
    try:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        log = DATA_DIR / "engine.log"
        if log.exists() and log.stat().st_size > 200_000:
            log.write_text("", encoding="utf-8")
        with open(log, "a", encoding="utf-8") as fh:
            fh.write(time.strftime("%H:%M:%S ") + msg + "\n")
    except OSError:
        pass


# --------------------------------------------------------------------------- #
# Engine loading: yt-dlp breaks whenever YouTube changes, so the app keeps a downloaded copy
# of the newest yt-dlp (a pure-Python zip) next to the one bundled in the APK and prefers it.
# --------------------------------------------------------------------------- #
def _drop_updated():
    shutil.rmtree(YTDLP_DIR, ignore_errors=True)
    for name in [m for m in sys.modules if m == "yt_dlp" or m.startswith("yt_dlp.")]:
        sys.modules.pop(name, None)
    sys.path[:] = [p for p in sys.path if p != str(YTDLP_ZIP)]


def _use_updated_ytdlp():
    marker = YTDLP_DIR / "app-version"
    try:
        if YTDLP_DIR.exists() and (not marker.exists() or marker.read_text() != APP_VERSION):
            shutil.rmtree(YTDLP_DIR, ignore_errors=True)  # a new APK ships a newer bundled copy
        if YTDLP_ZIP.exists() and zipfile.is_zipfile(YTDLP_ZIP):
            sys.path.insert(0, str(YTDLP_ZIP))
    except OSError:
        pass


def _update_ytdlp_later():
    try:
        YTDLP_DIR.mkdir(parents=True, exist_ok=True)
        if YTDLP_ZIP.exists() and time.time() - YTDLP_ZIP.stat().st_mtime < 24 * 3600:
            return
        time.sleep(20)  # let playback start first
        req = urllib.request.Request("https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp",
                                     headers={"User-Agent": "cybersigil"})
        tmp = YTDLP_DIR / "download.tmp"
        with urllib.request.urlopen(req, timeout=60) as r, open(tmp, "wb") as fh:
            shutil.copyfileobj(r, fh)
        ok = zipfile.is_zipfile(tmp) and "yt_dlp/__init__.py" in zipfile.ZipFile(tmp).namelist()
        if not ok or tmp.stat().st_size < 500_000:
            tmp.unlink(missing_ok=True)
            return
        os.replace(tmp, YTDLP_ZIP)
        (YTDLP_DIR / "app-version").write_text(APP_VERSION)
        _log("downloaded a newer yt-dlp; it is used from the next launch")
    except Exception as exc:  # offline etc.: harmless, retried next launch
        _log(f"yt-dlp update skipped: {str(exc)[:120]}")


def _load_engine():
    global yt_dlp, ytm, READY, ENGINE_ERROR, YTDLP_VERSION
    try:
        _use_updated_ytdlp()
        try:
            import yt_dlp as y
        except Exception as exc:
            _log(f"updated yt-dlp unusable ({exc}); using the bundled one")
            _drop_updated()
            import yt_dlp as y
        from ytmusicapi import YTMusic

        yt_dlp, ytm = y, YTMusic()
        YTDLP_VERSION = getattr(getattr(y, "version", None), "__version__", "")
        READY = True
        _log(f"engine ready (yt-dlp {YTDLP_VERSION})")
        threading.Thread(target=_update_ytdlp_later, daemon=True).start()
    except Exception as exc:  # noqa: BLE001
        ENGINE_ERROR = f"{type(exc).__name__}: {exc}"
        _log("engine failed to start: " + traceback.format_exc()[-600:])


def _need_engine():
    if ENGINE_ERROR:
        raise ApiError(503, f"Engine failed to start: {ENGINE_ERROR}")
    if not READY:
        raise ApiError(503, "Engine is still starting")


# --------------------------------------------------------------------------- #
# Normalisers (identical to backend/main.py)
# --------------------------------------------------------------------------- #
def _thumb(thumbs, size=544):
    if not thumbs:
        return ""
    t = thumbs[-1] if isinstance(thumbs, list) else thumbs
    url = t.get("url", "") if isinstance(t, dict) else str(t)
    if "googleusercontent.com" in url or "ggpht.com" in url:
        url = re.sub(r"=w\d+-h\d+.*$", f"=w{size}-h{size}-l90-rj", url)
    return url


def _parse_len(txt):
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


def _duration(item):
    secs = item.get("duration_seconds")
    if secs:
        return int(secs)
    return _parse_len(item.get("duration") or item.get("length"))


def norm_track(item, fallback_thumb=""):
    vid = item.get("videoId")
    if not vid:
        return None
    raw_artists = item.get("artists")
    if not raw_artists and item.get("author"):
        raw_artists = [{"name": item["author"], "id": None}]
    artists = [{"name": a.get("name", ""), "id": a.get("id")}
               for a in (raw_artists or []) if isinstance(a, dict) and a.get("name")]
    album = item.get("album")
    album_name = album.get("name") if isinstance(album, dict) else (album or None)
    album_id = album.get("id") if isinstance(album, dict) else None
    thumb = _thumb(item.get("thumbnails") or item.get("thumbnail")) or fallback_thumb
    return {
        "videoId": vid, "title": item.get("title", ""), "artists": artists,
        "artist": ", ".join(a["name"] for a in artists), "album": album_name, "albumId": album_id,
        "duration": _duration(item), "thumbnail": thumb, "year": item.get("year"),
        "explicit": bool(item.get("isExplicit")),
    }


def norm_album(item, default_artist=""):
    artists = item.get("artists") or []
    artist = ", ".join(a.get("name", "") for a in artists if isinstance(a, dict)) or default_artist
    return {"kind": "album", "browseId": item.get("browseId"), "title": item.get("title", ""), "artist": artist,
            "year": item.get("year"), "thumbnail": _thumb(item.get("thumbnails")), "albumType": item.get("type")}


def norm_artist(item):
    return {"kind": "artist", "browseId": item.get("browseId"),
            "name": item.get("artist") or item.get("title") or "", "thumbnail": _thumb(item.get("thumbnails"))}


def _check_id(video_id):
    if not VIDEO_ID_RE.match(video_id or ""):
        raise ApiError(400, "Invalid video id")


# --------------------------------------------------------------------------- #
# Catalogue endpoints
# --------------------------------------------------------------------------- #
def api_search(h, m, q):
    _need_engine()
    text = (q.get("q") or "").strip()
    typ = q.get("type", "songs")
    if not text:
        raise ApiError(422, "q is required")
    if typ not in ("songs", "albums", "artists"):
        raise ApiError(422, "bad type")
    limit = max(1, min(50, int(q.get("limit", 20) or 20)))
    try:
        raw = ytm.search(text, filter=typ, limit=limit, ignore_spelling=True)
    except Exception as exc:
        raise ApiError(502, f"YouTube Music search failed: {exc}")
    if typ == "songs":
        results = [t for t in (norm_track(r) for r in raw) if t]
    elif typ == "albums":
        results = [norm_album(r) for r in raw if r.get("browseId")]
    else:
        results = [norm_artist(r) for r in raw if r.get("browseId")]
    h.json({"query": text, "type": typ, "results": results})


def api_radio(h, m, q):
    _need_engine()
    vid = m.group(1)
    _check_id(vid)
    limit = max(5, min(50, int(q.get("limit", 25) or 25)))
    try:
        data = ytm.get_watch_playlist(videoId=vid, radio=True, limit=limit)
    except Exception as exc:
        raise ApiError(502, f"Radio lookup failed: {exc}")
    tracks = [t for t in (norm_track(t) for t in data.get("tracks", [])) if t and t["videoId"] != vid]
    h.json({"seed": vid, "tracks": tracks})


def api_album(h, m, q):
    _need_engine()
    browse_id = m.group(1)
    try:
        a = ytm.get_album(browse_id)
    except Exception as exc:
        raise ApiError(502, f"Album lookup failed: {exc}")
    thumb = _thumb(a.get("thumbnails"))
    artist = ", ".join(x.get("name", "") for x in (a.get("artists") or []) if isinstance(x, dict))
    tracks = []
    for t in a.get("tracks", []):
        if not t.get("videoId"):
            continue
        nt = norm_track({**t, "album": {"name": a.get("title", ""), "id": browse_id}, "year": a.get("year")},
                        fallback_thumb=thumb)
        if nt:
            tracks.append(nt)
    h.json({"kind": "album", "browseId": browse_id, "title": a.get("title", ""), "artist": artist,
            "year": a.get("year"), "thumbnail": thumb, "tracks": tracks})


def api_artist(h, m, q):
    _need_engine()
    cid = m.group(1)
    try:
        a = ytm.get_artist(cid)
    except Exception as exc:
        raise ApiError(502, f"Artist lookup failed: {exc}")
    name = a.get("name", "")
    songs = [norm_track(s) for s in (a.get("songs") or {}).get("results", [])]
    albums = []
    for section in ("albums", "singles"):
        for x in (a.get(section) or {}).get("results", []):
            if x.get("browseId"):
                albums.append(norm_album(x, default_artist=name))
    h.json({"kind": "artist", "browseId": cid, "name": name, "description": a.get("description") or "",
            "thumbnail": _thumb(a.get("thumbnails")), "songs": [s for s in songs if s], "albums": albums})


def api_home(h, m, q):
    _need_engine()
    try:
        raw = ytm.get_home(limit=4)
    except Exception:
        return h.json({"shelves": []})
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
    h.json({"shelves": shelves})


# --------------------------------------------------------------------------- #
# Audio: yt-dlp downloads the track (it knows how to keep YouTube happy) into the cache and we
# serve the growing file with Range support, so playback starts before the download ends.
# --------------------------------------------------------------------------- #
class Job:
    def __init__(self):
        self.path = None
        self.total = None
        self.done = False
        self.error = None


_jobs = {}
_jobs_lock = threading.Lock()
_dl_slots = threading.Semaphore(3)


def _download_with(video_id, clients, job):
    def hook(d):
        if d.get("status") == "downloading":
            job.path = Path(d.get("tmpfilename") or d.get("filename"))
            if d.get("total_bytes"):
                job.total = int(d["total_bytes"])

    opts = {
        "format": AUDIO_FORMAT, "quiet": True, "no_warnings": True, "noplaylist": True,
        "outtmpl": str(CACHE_DIR / "%(id)s.%(ext)s"), "socket_timeout": 20, "retries": 5,
        "fragment_retries": 5, "extractor_retries": 2, "nopart": True, "overwrites": True,
        "noprogress": True, "progress_hooks": [hook], "cachedir": str(DATA_DIR / "ytdlp-cache"),
    }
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


def _trim_cache():
    with _jobs_lock:
        finished = [(v, j) for v, j in _jobs.items() if j.done and j.path]
        if len(finished) <= CACHE_KEEP:
            return
        finished.sort(key=lambda x: x[1].path.stat().st_mtime if x[1].path.exists() else 0, reverse=True)
        for vid, j in finished[CACHE_KEEP:]:
            try:
                j.path.unlink()
            except OSError:
                pass
            _jobs.pop(vid, None)


def _run_job(video_id, job):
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
                job.path, job.total, job.done = path, path.stat().st_size, True
                _log(f"{video_id} client={name}: {job.total // 1024} KB in {time.time() - t0:.1f}s")
                if idx in _good_clients:
                    _good_clients.remove(idx)
                _good_clients.insert(0, idx)
                _trim_cache()
                return
            except Exception as exc:  # noqa: BLE001
                last_err = exc
                _log(f"{video_id} client={name}: failed: {str(exc)[:220]}")
        job.error = f"no working audio source ({last_err})"
        if job.path:
            try:
                job.path.unlink()
            except OSError:
                pass


def start_job(video_id):
    with _jobs_lock:
        job = _jobs.get(video_id)
        if job and not job.error and (not job.done or (job.path and job.path.exists())):
            return job
        job = Job()
        _jobs[video_id] = job
    threading.Thread(target=_run_job, args=(video_id, job), daemon=True).start()
    return job


def _media_type(path):
    return MEDIA_TYPES.get(Path(path).suffix.lower(), "audio/mp4")


def api_stream(h, m, q):
    _need_engine()
    vid = m.group(1)
    _check_id(vid)
    rng = h.headers.get("Range", "")
    job = start_job(vid)
    if rng.replace(" ", "") in ("bytes=0-1", "bytes=0-0") and not job.done:
        return h.empty(204)  # the UI "warms" tracks with a tiny ranged request
    deadline = time.time() + 45
    while not job.done and not job.error and not (job.path and job.total):
        if time.time() > deadline:
            raise ApiError(504, "Timed out waiting for the audio")
        time.sleep(0.03)
    if job.error:
        raise ApiError(502, f"Could not get audio: {job.error}")
    h.send_media(job.path, _media_type(job.path), rng, job)


# --------------------------------------------------------------------------- #
# Thumbnail proxy
# --------------------------------------------------------------------------- #
def _art_ok(url):
    try:
        u = urlparse(url)
    except ValueError:
        return False
    host = (u.hostname or "").lower()
    return u.scheme in ("http", "https") and any(host == x or host.endswith("." + x) for x in ART_HOSTS)


def api_art(h, m, q):
    u = q.get("u", "")
    if not _art_ok(u) or len(u) > 600:
        raise ApiError(400, "Unsupported image host")
    try:
        req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=15) as r:
            body, ctype = r.read(), r.headers.get("Content-Type", "image/jpeg")
    except Exception:
        raise ApiError(502, "Could not fetch image")
    h.raw(200, body, ctype, {"Cache-Control": "public, max-age=604800"})


# --------------------------------------------------------------------------- #
# Offline vault (files live in the app's private storage)
# --------------------------------------------------------------------------- #
_off_lock = threading.Lock()
_off_status = {}
_TRACK_KEYS = ("videoId", "title", "artists", "artist", "album", "albumId", "duration", "thumbnail", "year", "explicit")


def _off_load():
    try:
        data = json.loads(OFFLINE_INDEX.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _atomic_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(obj, fh)
    os.replace(tmp, path)


def _off_worker(video_id, track):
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
                req = urllib.request.Request(thumb, headers={"User-Agent": "Mozilla/5.0"})
                with urllib.request.urlopen(req, timeout=15) as r:
                    data = r.read()
                if data:
                    (OFFLINE_DIR / f"{video_id}.jpg").write_bytes(data)
                    art_ext = "jpg"
            except Exception:
                pass
        size = dest.stat().st_size
        with _off_lock:
            idx = _off_load()
            idx[video_id] = {"track": track, "file": dest.name, "art": art_ext, "size": size,
                             "at": int(time.time() * 1000)}
            _atomic_json(OFFLINE_INDEX, idx)
        st.update(state="done", got=size, total=size)
        _log(f"offline: saved {video_id} ({size // 1024} KB)")
    except Exception as exc:  # noqa: BLE001
        st.update(state="error", error=str(exc)[:200])
        _log(f"offline: {video_id} failed: {str(exc)[:200]}")


def api_off_list(h, m, q):
    with _off_lock:
        idx = _off_load()
    items = [{"videoId": v, "track": e.get("track", {}), "size": e.get("size", 0), "at": e.get("at", 0),
              "hasArt": bool(e.get("art"))}
             for v, e in idx.items() if (OFFLINE_DIR / e.get("file", "")).exists()]
    h.json({"items": items})


def api_off_add(h, m, q):
    _need_engine()
    vid = m.group(1)
    _check_id(vid)
    try:
        body = json.loads(h.read_body() or b"{}")
    except ValueError:
        body = {}
    track = {k: body.get(k) for k in _TRACK_KEYS if isinstance(body, dict) and k in body}
    track["videoId"] = vid
    with _off_lock:
        if vid in _off_load():
            return h.json({"state": "done"})
    cur = _off_status.get(vid)
    if cur and cur.get("state") == "downloading":
        return h.json(cur)
    _off_status[vid] = {"state": "downloading", "got": 0, "total": 0}
    threading.Thread(target=_off_worker, args=(vid, track), daemon=True).start()
    h.json(_off_status[vid])


def api_off_status(h, m, q):
    _check_id(m.group(1))
    h.json(_off_status.get(m.group(1)) or {"state": "none"})


def _off_entry(video_id):
    _check_id(video_id)
    with _off_lock:
        e = _off_load().get(video_id)
    if not e:
        raise ApiError(404, "Not saved offline")
    return e


def api_off_file(h, m, q):
    vid = m.group(1)
    e = _off_entry(vid)
    path = OFFLINE_DIR / e["file"]
    if not path.exists():
        raise ApiError(404, "File missing")
    h.send_media(path, _media_type(path), h.headers.get("Range", ""), None)


def api_off_art(h, m, q):
    vid = m.group(1)
    e = _off_entry(vid)
    path = OFFLINE_DIR / f"{vid}.{e.get('art') or 'jpg'}"
    if not path.exists():
        raise ApiError(404, "No art")
    h.raw(200, path.read_bytes(), "image/jpeg", {"Cache-Control": "public, max-age=604800"})


def _off_delete_files(video_id, e):
    for name in (e.get("file"), f"{video_id}.{e.get('art') or 'jpg'}"):
        if name:
            try:
                (OFFLINE_DIR / name).unlink()
            except OSError:
                pass
    _off_status.pop(video_id, None)


def api_off_remove(h, m, q):
    vid = m.group(1)
    _check_id(vid)
    with _off_lock:
        idx = _off_load()
        e = idx.pop(vid, None)
        if e:
            _off_delete_files(vid, e)
            _atomic_json(OFFLINE_INDEX, idx)
    h.json({"ok": True})


def api_off_clear(h, m, q):
    with _off_lock:
        for vid, e in _off_load().items():
            _off_delete_files(vid, e)
        _atomic_json(OFFLINE_INDEX, {})
    h.json({"ok": True})


# --------------------------------------------------------------------------- #
# Library backup + health
# --------------------------------------------------------------------------- #
def api_lib_get(h, m, q):
    try:
        h.json(json.loads(LIBRARY_FILE.read_text(encoding="utf-8")))
    except (OSError, ValueError):
        h.json({})


def api_lib_put(h, m, q):
    raw = h.read_body()
    if len(raw) > MAX_LIBRARY_BYTES:
        raise ApiError(413, "Library too large")
    try:
        data = json.loads(raw)
    except ValueError:
        raise ApiError(400, "Invalid JSON")
    if not isinstance(data, dict):
        raise ApiError(400, "Expected an object")
    try:
        _atomic_json(LIBRARY_FILE, data)
    except OSError as exc:
        raise ApiError(500, f"Could not save library: {exc}")
    h.json({"ok": True})


def api_health(h, m, q):
    h.json({"ok": True, "ready": READY, "error": ENGINE_ERROR, "local": True, "auth": False,
            "version": APP_VERSION, "engine": "android", "ytdlp": YTDLP_VERSION})


ID = r"([A-Za-z0-9_-]{11})"
ROUTES = [
    ("GET", r"^/api/health$", api_health),
    ("GET", r"^/api/search$", api_search),
    ("GET", r"^/api/radio/([^/]+)$", api_radio),
    ("GET", r"^/api/album/([^/]+)$", api_album),
    ("GET", r"^/api/artist/([^/]+)$", api_artist),
    ("GET", r"^/api/home$", api_home),
    ("GET", r"^/api/stream/([^/]+)$", api_stream),
    ("GET", r"^/api/art$", api_art),
    ("GET", r"^/api/offline$", api_off_list),
    ("DELETE", r"^/api/offline$", api_off_clear),
    ("POST", r"^/api/offline/([^/]+)$", api_off_add),
    ("GET", r"^/api/offline/status/([^/]+)$", api_off_status),
    ("GET", r"^/api/offline/file/([^/]+)$", api_off_file),
    ("GET", r"^/api/offline/art/([^/]+)$", api_off_art),
    ("DELETE", r"^/api/offline/([^/]+)$", api_off_remove),
    ("GET", r"^/api/library$", api_lib_get),
    ("PUT", r"^/api/library$", api_lib_put),
]
ROUTES = [(m, re.compile(rx), fn) for m, rx, fn in ROUTES]


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"  # keep-alive: the player seeks with many small ranged requests
    server_version = "CybersigilEngine"

    def log_message(self, *args):
        pass

    # the interface is served from http://localhost (Capacitor) so every reply carries CORS headers
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges")
        super().end_headers()

    def read_body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(n) if n else b""

    def raw(self, status, body, ctype, extra=None):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def json(self, obj, status=200):
        self.raw(status, json.dumps(obj).encode("utf-8"), "application/json")

    def empty(self, status):
        self.send_response(status)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def send_media(self, path, ctype, rng, job):
        """Serve `path` with Range support. While `job` is still downloading, stream the growing
        file using the exact final length so the player can start immediately."""
        path = Path(path)
        total = job.total if (job and not job.done) else path.stat().st_size
        mt = _RANGE_RE.match(rng.replace(" ", "")) if rng else None
        start = int(mt.group(1)) if mt and mt.group(1) else 0
        end = min(int(mt.group(2)), total - 1) if mt and mt.group(2) else total - 1
        if start >= total or start > end:
            raise ApiError(416, "Range not satisfiable")
        self.send_response(206 if mt else 200)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Cache-Control", "no-store" if job and not job.done else "private, max-age=3600")
        if mt:
            self.send_header("Content-Range", f"bytes {start}-{end}/{total}")
        self.end_headers()
        if self.command == "HEAD":
            return
        pos = start
        with open(path, "rb") as fh:
            while pos <= end:
                avail = os.path.getsize(path) - pos
                if avail > 0:
                    fh.seek(pos)
                    chunk = fh.read(min(262144, avail, end - pos + 1))
                    if chunk:
                        pos += len(chunk)
                        self.wfile.write(chunk)
                        continue
                if job and (job.error or (job.done and avail <= 0)):
                    break
                if not job:
                    break
                time.sleep(0.04)
        if pos <= end:  # download died mid-way: drop the connection so the player retries
            self.close_connection = True

    def _route(self, method):
        try:
            u = urlparse(self.path)
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            for m, rx, fn in ROUTES:
                if m == method:
                    mt = rx.match(u.path)
                    if mt:
                        return fn(self, mt, q)
            self.json({"detail": "Not found"}, 404)
        except ApiError as e:
            try:
                self.json({"detail": e.detail}, e.status)
            except OSError:
                pass
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
        except Exception as exc:  # noqa: BLE001
            _log("handler error: " + traceback.format_exc()[-500:])
            try:
                self.json({"detail": f"Internal error: {exc}"}, 500)
            except OSError:
                pass

    def do_OPTIONS(self):
        self.empty(204)

    def do_GET(self):
        self._route("GET")

    def do_HEAD(self):
        self._route("GET")

    def do_POST(self):
        self._route("POST")

    def do_PUT(self):
        self._route("PUT")

    def do_DELETE(self):
        self._route("DELETE")


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 64


def serve(port=PORT):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(CACHE_DIR, ignore_errors=True)  # partial downloads from a previous run
    srv = Server(("127.0.0.1", port), Handler)
    threading.Thread(target=_load_engine, daemon=True).start()  # heavy imports off the request path
    _log(f"listening on 127.0.0.1:{port}")
    srv.serve_forever()
