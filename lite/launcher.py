"""CYBERSIGIL launcher without Electron.
Creates its own Python environment on first run, starts the backend, and opens the UI in a
standalone Edge/Chrome "app" window (no tabs, no address bar). Closing the window stops everything."""
import ctypes
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
DIST = ROOT / "frontend" / "dist"
HOME = Path(os.getenv("LOCALAPPDATA") or Path.home() / ".local" / "share") / "CyberSigil"
VENV = HOME / "venv"
DATA = HOME / "data"
PROFILE = HOME / "browser-profile"
STAMP = VENV / ".cybersigil-ok"
LOG = HOME / "cybersigil.log"
PREFERRED = 17845
WIN = os.name == "nt"
PY = VENV / ("Scripts/python.exe" if WIN else "bin/python")
CHECK = "import fastapi, uvicorn, ytmusicapi, yt_dlp, httpx"


def say(msg):
    print(msg, flush=True)


def die(msg):
    say("\nERROR: " + msg)
    if WIN:
        ctypes.windll.user32.MessageBoxW(0, msg + f"\n\nLog: {LOG}", "CYBERSIGIL", 0x10)
    input("\nPress Enter to close...")
    sys.exit(1)


def run(args, **kw):
    return subprocess.run(args, capture_output=True, text=True, **kw)


def port_free(p):
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", p)) != 0


def healthy(p):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{p}/api/health", timeout=1.5) as r:
            return r.status == 200
    except Exception:
        return False


def ensure_env():
    HOME.mkdir(parents=True, exist_ok=True)
    if PY.exists() and run([str(PY), "-c", CHECK]).returncode == 0:
        return
    if PY.exists() and run([str(PY), "--version"]).returncode != 0:
        shutil.rmtree(VENV, ignore_errors=True)
    if not PY.exists():
        say("First run: creating the audio engine (one time)...")
        r = run([sys.executable, "-m", "venv", str(VENV)])
        if r.returncode:
            die("Could not create a Python environment:\n" + (r.stderr or r.stdout))
    say("First run: installing components (needs internet, 1-2 minutes)...")
    r = subprocess.run([str(PY), "-m", "pip", "install", "--disable-pip-version-check", "--prefer-binary",
                        "-r", str(BACKEND / "requirements.txt")])
    if r.returncode or run([str(PY), "-c", CHECK]).returncode:
        die("Installing the backend packages failed. Check your internet connection and run again.")
    STAMP.write_text(str(time.time()))


def maybe_update():
    try:
        last = float(STAMP.read_text())
    except Exception:
        last = 0
    if time.time() - last < 7 * 86400:
        return
    say("Updating the streaming engine (yt-dlp)...")
    r = subprocess.run([str(PY), "-m", "pip", "install", "-U", "--disable-pip-version-check", "--prefer-binary",
                        "-q", "yt-dlp", "yt-dlp-ejs", "ytmusicapi"])
    if r.returncode == 0:
        STAMP.write_text(str(time.time()))


def find_browser():
    pf = [os.getenv("ProgramFiles", r"C:\Program Files"), os.getenv("ProgramFiles(x86)", r"C:\Program Files (x86)"),
          os.getenv("LOCALAPPDATA", "")]
    rel = [r"Microsoft\Edge\Application\msedge.exe", r"Google\Chrome\Application\chrome.exe",
           r"BraveSoftware\Brave-Browser\Application\brave.exe"]
    for base in pf:
        for r_ in rel:
            p = Path(base) / r_
            if base and p.exists():
                return str(p)
    for name in ("msedge", "google-chrome", "chromium", "chrome"):
        p = shutil.which(name)
        if p:
            return p
    return None


def main():
    if not (DIST / "index.html").exists():
        die("frontend/dist is missing - the interface is not built.")
    ensure_env()
    maybe_update()

    port = PREFERRED
    backend = None
    if not port_free(port) and not healthy(port):
        port = next(p for p in range(PREFERRED + 1, PREFERRED + 50) if port_free(p))
    if port_free(port):
        say("Starting the audio engine...")
        DATA.mkdir(parents=True, exist_ok=True)
        env = {**os.environ, "CYBERSIGIL_PORT": str(port), "CYBERSIGIL_DIST": str(DIST),
               "CYBERSIGIL_DATA": str(DATA), "PYTHONIOENCODING": "utf-8", "PYTHONUNBUFFERED": "1"}
        logf = open(LOG, "w", encoding="utf-8")
        backend = subprocess.Popen([str(PY), "main.py"], cwd=BACKEND, env=env, stdout=logf, stderr=subprocess.STDOUT,
                                   creationflags=0x08000000 if WIN else 0)  # CREATE_NO_WINDOW
    for _ in range(150):
        if healthy(port):
            break
        if backend and backend.poll() is not None:
            die("The audio engine stopped immediately:\n" + LOG.read_text(encoding="utf-8", errors="replace")[-1200:])
        time.sleep(0.3)
    else:
        die("The audio engine did not start in time.\n" + LOG.read_text(encoding="utf-8", errors="replace")[-1200:])

    url = f"http://127.0.0.1:{port}/"
    browser = find_browser()
    say("Opening CYBERSIGIL...")
    if WIN:  # hide this console now that setup is done
        hwnd = ctypes.windll.kernel32.GetConsoleWindow()
        if hwnd:
            ctypes.windll.user32.ShowWindow(hwnd, 0)
    try:
        if browser:
            PROFILE.mkdir(parents=True, exist_ok=True)
            subprocess.run([browser, f"--app={url}", f"--user-data-dir={PROFILE}", "--window-size=1440,900",
                            "--autoplay-policy=no-user-gesture-required", "--no-first-run",
                            "--no-default-browser-check"])
        else:
            import webbrowser
            webbrowser.open(url)
            say("No Edge/Chrome found; opened your default browser. Press Ctrl+C here to stop.")
            while True:
                time.sleep(3600)
    except KeyboardInterrupt:
        pass
    finally:
        if backend and backend.poll() is None:
            if WIN:
                subprocess.run(["taskkill", "/pid", str(backend.pid), "/T", "/F"], capture_output=True)
            else:
                backend.terminate()


if __name__ == "__main__":
    main()
