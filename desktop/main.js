// CYBERSIGIL desktop shell.
//
// What it does on every launch:
//   1. Picks a free local port (prefers a fixed one so the UI's saved data keeps the same origin).
//   2. Finds / prepares the Python backend:
//        - installed build:  resources/backend-bin/cybersigil-backend[.exe]   (PyInstaller, no Python needed)
//        - otherwise:        a private virtualenv in the app's data folder, created and filled
//                            automatically the first time (needs Python 3.10+ installed once)
//   3. Starts the backend, waits until it answers, opens the window.
//   4. Stops the backend when the app quits.
const { app, BrowserWindow, Menu, dialog, shell, clipboard } = require("electron");
const { spawn, spawnSync } = require("child_process");
const path = require("path");
const fs = require("fs");
const http = require("http");
const net = require("net");
const os = require("os");
const crypto = require("crypto");

const IS_WIN = process.platform === "win32";
const PREFERRED_PORT = Number(process.env.CYBERSIGIL_PORT) || 17845;
const ROOT = app.isPackaged ? process.resourcesPath : path.join(__dirname, "..");
const BACKEND_DIR = path.join(ROOT, "backend");
const DIST_DIR = path.join(ROOT, "frontend", "dist");
const FROZEN_BACKEND = path.join(ROOT, "backend-bin", IS_WIN ? "cybersigil-backend.exe" : "cybersigil-backend");

app.setName("CYBERSIGIL");

let backend = null;
let win = null;
let splash = null;
let port = PREFERRED_PORT;
let quitting = false;
let logPath = null;
let logStream = null;

// ------------------------------------------------------------------ helpers --
function log(line) {
  const text = `[${new Date().toISOString()}] ${line}\n`;
  try {
    logStream?.write(text);
  } catch {
    /* ignore */
  }
}

function tailLog(n = 25) {
  try {
    return fs.readFileSync(logPath, "utf8").split("\n").slice(-n).join("\n");
  } catch {
    return "(no log)";
  }
}

function setStatus(text, detail = "") {
  log(`status: ${text} ${detail}`);
  if (!splash || splash.isDestroyed()) return;
  const js = `window.__set(${JSON.stringify(text)}, ${JSON.stringify(detail)})`;
  splash.webContents.executeJavaScript(js).catch(() => {});
}

function showSplash() {
  splash = new BrowserWindow({
    width: 460,
    height: 260,
    frame: false,
    resizable: false,
    movable: true,
    backgroundColor: "#050505",
    show: false,
    alwaysOnTop: false,
    webPreferences: { contextIsolation: true },
  });
  const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#050505;color:#E8ECF2;
    font-family:Segoe UI,system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;
    height:100vh;border:1px solid rgba(220,225,235,.18);box-sizing:border-box;-webkit-app-region:drag;user-select:none">
    <svg width="54" height="54" viewBox="-50 -50 100 100"><path d="M0-44 7-12 44 0 7 12 0 44-7 12-44 0-7-12Z" fill="none" stroke="#E8ECF2" stroke-width="2.4">
    <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="6s" repeatCount="indefinite"/></path></svg>
    <div style="letter-spacing:.28em;font-weight:800;font-size:20px;margin-top:14px">CYBERSIGIL</div>
    <div id="s" style="margin-top:16px;font-size:13px;opacity:.85">Starting…</div>
    <div id="d" style="margin-top:6px;font-size:11px;opacity:.45;max-width:400px;text-align:center;height:28px;overflow:hidden"></div>
    <script>window.__set=(a,b)=>{document.getElementById('s').textContent=a;document.getElementById('d').textContent=b||''}</script>`;
  splash.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  splash.once("ready-to-show", () => splash && !splash.isDestroyed() && splash.show());
}

function closeSplash() {
  if (splash && !splash.isDestroyed()) splash.destroy();
  splash = null;
}

function fatal(title, message) {
  log(`FATAL ${title}: ${message}`);
  closeSplash();
  dialog.showErrorBox(title, `${message}\n\nLog file:\n${logPath}`);
  quitting = true;
  stopBackend();
  app.quit();
}

function get(urlPath, timeout = 1500) {
  return new Promise((resolve) => {
    const req = http.get({ host: "127.0.0.1", port, path: urlPath, timeout }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on("error", () => resolve(0));
    req.on("timeout", () => {
      req.destroy();
      resolve(0);
    });
  });
}

const isPortFree = (p) =>
  new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(p, "127.0.0.1");
  });

async function pickPort() {
  // A previous CYBERSIGIL backend (or a dev server) already on the preferred port? reuse it.
  port = PREFERRED_PORT;
  if (await isPortFree(port)) return { reuse: false };
  if ((await get("/api/health")) === 200) return { reuse: true };
  for (let p = PREFERRED_PORT + 1; p < PREFERRED_PORT + 50; p++) {
    if (await isPortFree(p)) {
      port = p;
      log(`preferred port busy, using ${p}`);
      return { reuse: false };
    }
  }
  throw new Error("No free local port found.");
}

// ------------------------------------------------------------------- python --
function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { encoding: "utf8", windowsHide: true, ...opts });
}

function findSystemPython() {
  const candidates = IS_WIN
    ? [["py", ["-3"]], ["python", []], ["python3", []]]
    : [["python3", []], ["python", []]];
  for (const [cmd, pre] of candidates) {
    const r = run(cmd, [...pre, "-c", "import sys;print(sys.version_info[0]*100+sys.version_info[1])"]);
    if (r.status === 0) {
      const v = parseInt(String(r.stdout).trim(), 10);
      if (v >= 310) return { cmd, pre };
      log(`${cmd} is too old (${v})`);
    }
  }
  return null;
}

function venvPython(dir) {
  return IS_WIN ? path.join(dir, "Scripts", "python.exe") : path.join(dir, "bin", "python");
}

// Streams a long command's output into the splash; resolves with exit code.
function runStreaming(cmd, args, label) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { windowsHide: true });
    const onData = (d) => {
      const line = String(d).trim().split(/\r?\n/).pop();
      if (line) {
        log(line);
        setStatus(label, line.slice(0, 120));
      }
    };
    p.stdout.on("data", onData);
    p.stderr.on("data", onData);
    p.on("error", (e) => {
      log(`spawn error: ${e.message}`);
      resolve(-1);
    });
    p.on("close", (code) => resolve(code ?? -1));
  });
}

const DEPS_CHECK = "import fastapi, uvicorn, ytmusicapi, yt_dlp, httpx";

async function ensureVenv() {
  const venvDir = path.join(app.getPath("userData"), "venv");
  const py = venvPython(venvDir);
  const stamp = path.join(venvDir, ".cybersigil-ok");
  const reqFile = path.join(BACKEND_DIR, "requirements.txt");

  if (fs.existsSync(py) && run(py, ["-c", DEPS_CHECK]).status === 0) return { py, venvDir, stamp };

  const sys = findSystemPython();
  if (!sys) {
    throw new Error(
      "Python 3.10 or newer was not found.\n\nInstall it once from https://www.python.org/downloads/ " +
        "(tick “Add python.exe to PATH”), then start CYBERSIGIL again."
    );
  }
  if (fs.existsSync(py) && run(py, ["--version"]).status !== 0) {
    fs.rmSync(venvDir, { recursive: true, force: true }); // broken venv (Python was moved/removed)
  }
  if (!fs.existsSync(py)) {
    setStatus("First run: creating the audio engine", "one-time setup, about a minute");
    const r = run(sys.cmd, [...sys.pre, "-m", "venv", venvDir]);
    if (r.status !== 0) throw new Error(`Could not create a Python environment:\n${r.stderr || r.stdout}`);
  }
  setStatus("First run: installing components", "needs internet · one time only");
  const code = await runStreaming(
    py,
    ["-m", "pip", "install", "--disable-pip-version-check", "--prefer-binary", "-r", reqFile],
    "First run: installing components"
  );
  if (code !== 0 || run(py, ["-c", DEPS_CHECK]).status !== 0) {
    throw new Error("Installing the backend packages failed. Check your internet connection and try again.");
  }
  fs.writeFileSync(stamp, String(Date.now()));
  return { py, venvDir, stamp };
}

// Weekly background refresh of yt-dlp & friends: YouTube breaks old versions all the time.
async function maybeUpdateEngine(py, stamp, force = false) {
  let last = 0;
  try {
    last = Number(fs.readFileSync(stamp, "utf8")) || 0;
  } catch {
    /* first time */
  }
  if (!force && Date.now() - last < 7 * 864e5) return;
  setStatus("Updating the streaming engine", "yt-dlp · ytmusicapi");
  const code = await runStreaming(
    py,
    ["-m", "pip", "install", "-U", "--disable-pip-version-check", "--prefer-binary", "-q",
     "yt-dlp", "yt-dlp-ejs", "ytmusicapi"],
    "Updating the streaming engine"
  );
  if (code === 0) {
    try {
      fs.writeFileSync(stamp, String(Date.now()));
    } catch {
      /* ignore */
    }
  } else log("engine update skipped (offline?)");
}

// ------------------------------------------------------------ phone access --
// Off by default: the backend only listens on this PC. When switched on it listens on the LAN,
// protected by a random access key, so the CYBERSIGIL Android app can stream + download from here.
const settingsFile = () => path.join(app.getPath("userData"), "settings.json");
function loadSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), "utf8"));
  } catch {
    return {};
  }
}
function saveSettings(patch) {
  const next = { ...loadSettings(), ...patch };
  try {
    fs.writeFileSync(settingsFile(), JSON.stringify(next, null, 2));
  } catch (e) {
    log(`could not save settings: ${e.message}`);
  }
  return next;
}
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === "IPv4" && !i.internal) out.push(i.address);
  }
  return out;
}

async function phoneAccessDialog() {
  const st = loadSettings();
  if (!st.phoneAccess) {
    const { response } = await dialog.showMessageBox(win, {
      type: "question",
      title: "Phone access",
      message: "Let the CYBERSIGIL Android app connect to this PC?",
      detail:
        "CYBERSIGIL will accept connections from devices on your Wi-Fi, protected by a private access key. " +
        "Windows may ask you to allow it through the firewall — choose “Private networks”.\n\nThe app restarts to apply this.",
      buttons: ["Turn on", "Cancel"],
      defaultId: 0,
      cancelId: 1,
    });
    if (response !== 0) return;
    saveSettings({ phoneAccess: true, key: st.key || crypto.randomBytes(9).toString("base64url") });
    app.relaunch();
    app.exit(0);
    return;
  }
  const addrs = lanAddresses().map((a) => `http://${a}:${port}`);
  const { response } = await dialog.showMessageBox(win, {
    type: "info",
    title: "Phone access is ON",
    message: "Enter these in the Android app (plug icon → Connect your server)",
    detail: `Server address:\n${addrs.join("\n") || "(no Wi-Fi / LAN address found)"}\n\nAccess key:\n${st.key}\n\nThe phone must be on the same Wi-Fi as this PC.`,
    buttons: ["Copy address", "Copy key", "Turn off", "Close"],
    defaultId: 3,
    cancelId: 3,
  });
  if (response === 0) clipboard.writeText(addrs[0] || "");
  else if (response === 1) clipboard.writeText(st.key || "");
  else if (response === 2) {
    saveSettings({ phoneAccess: false });
    app.relaunch();
    app.exit(0);
  }
}

// ------------------------------------------------------------------ backend --
function backendEnv() {
  const dataDir = path.join(app.getPath("userData"), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const st = loadSettings();
  const lan = st.phoneAccess && st.key ? { CYBERSIGIL_HOST: "0.0.0.0", CYBERSIGIL_TOKEN: st.key } : {};
  return {
    ...process.env,
    ...lan,
    CYBERSIGIL_PORT: String(port),
    CYBERSIGIL_DIST: DIST_DIR,
    CYBERSIGIL_DATA: dataDir,
    // lets yt-dlp use Electron's bundled Node as its JavaScript runtime when none is installed
    CYBERSIGIL_NODE: process.execPath,
    ELECTRON_RUN_AS_NODE: "1",
    PYTHONUNBUFFERED: "1",
    PYTHONIOENCODING: "utf-8",
  };
}

function startBackend(cmd, args, cwd) {
  log(`spawn: ${cmd} ${args.join(" ")}`);
  const proc = spawn(cmd, args, { cwd, env: backendEnv(), windowsHide: true });
  backend = proc;
  proc.stdout.on("data", (d) => log(`[backend] ${String(d).trimEnd()}`));
  proc.stderr.on("data", (d) => log(`[backend] ${String(d).trimEnd()}`));
  proc.on("error", (e) => fatal("CYBERSIGIL could not start its backend", e.message));
  proc.on("exit", (code) => {
    log(`backend exited (${code})`);
    if (backend === proc) backend = null;
    if (!quitting && !proc.stoppedOnPurpose && win) {
      dialog.showErrorBox("CYBERSIGIL backend stopped", `The audio backend exited unexpectedly (code ${code}).\n\n${tailLog(12)}`);
      app.quit();
    }
  });
}

function stopBackend() {
  const b = backend;
  backend = null;
  if (!b || b.killed) return;
  b.stoppedOnPurpose = true;
  try {
    if (IS_WIN) spawn("taskkill", ["/pid", String(b.pid), "/T", "/F"], { windowsHide: true });
    else b.kill();
  } catch {
    /* already gone */
  }
}

async function waitForBackend(timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (!backend) return false; // died
    if ((await get("/api/health")) === 200) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

async function launchBackend() {
  if (fs.existsSync(FROZEN_BACKEND)) {
    startBackend(FROZEN_BACKEND, [], path.dirname(FROZEN_BACKEND));
    return;
  }
  const { py, stamp } = await ensureVenv();
  await maybeUpdateEngine(py, stamp);
  setStatus("Starting the audio engine");
  startBackend(py, ["main.py"], BACKEND_DIR);
}

// ------------------------------------------------------------------- window --
function buildMenu() {
  const template = [
    {
      label: "CYBERSIGIL",
      submenu: [
        {
          label: "Update streaming engine now",
          enabled: !fs.existsSync(FROZEN_BACKEND),
          click: async () => {
            const { py, stamp } = await ensureVenv();
            stopBackend();
            showSplash();
            await maybeUpdateEngine(py, stamp, true);
            await launchBackend();
            await waitForBackend();
            closeSplash();
            win?.webContents.reloadIgnoringCache();
          },
        },
        { label: "Phone access (Wi-Fi)…", click: () => phoneAccessDialog() },
        { label: "Open log file", click: () => shell.showItemInFolder(logPath) },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    { label: "View", submenu: [{ role: "reload" }, { role: "forceReload" }, { role: "toggleDevTools" }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { role: "togglefullscreen" }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const origin = `http://127.0.0.1:${port}`;
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: "#050505",
    title: "CYBERSIGIL",
    icon: path.join(__dirname, "build", "icon.png"),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      autoplayPolicy: "no-user-gesture-required",
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.once("ready-to-show", () => {
    closeSplash();
    win.show();
  });
  // external links open in the default browser; the app itself never navigates away
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith(origin)) {
      e.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
  win.webContents.on("render-process-gone", (_e, d) => log(`renderer gone: ${d.reason}`));
  const st = loadSettings();
  win.loadURL(st.phoneAccess && st.key ? `${origin}/?k=${encodeURIComponent(st.key)}` : origin);
  win.on("closed", () => (win = null));
}

// --------------------------------------------------------------------- boot --
// hardware media keys (play/pause/next) via the page's MediaSession
app.commandLine.appendSwitch("enable-features", "HardwareMediaKeyHandling,MediaSessionService");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    logPath = path.join(app.getPath("userData"), "cybersigil.log");
    try {
      fs.mkdirSync(path.dirname(logPath), { recursive: true });
      logStream = fs.createWriteStream(logPath, { flags: "w" });
    } catch {
      /* logging is best-effort */
    }
    log(`CYBERSIGIL starting · packaged=${app.isPackaged} root=${ROOT}`);

    if (!fs.existsSync(path.join(DIST_DIR, "index.html"))) {
      return fatal(
        "Interface not built",
        "frontend/dist is missing. Run the start script again (it builds the interface), or run “npm run build-ui” in the desktop folder."
      );
    }

    showSplash();
    buildMenu();
    try {
      const { reuse } = await pickPort();
      if (!reuse) await launchBackend();
    } catch (e) {
      return fatal("CYBERSIGIL could not start", e.message);
    }

    setStatus("Waiting for the audio engine");
    if (!(await waitForBackend())) {
      return fatal("The audio engine did not start", `Last log lines:\n\n${tailLog(14)}`);
    }
    createWindow();
  });

  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => {
    quitting = true;
    stopBackend();
  });
  app.on("will-quit", stopBackend);
}
