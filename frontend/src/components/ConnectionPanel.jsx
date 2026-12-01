import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useUI } from "../lib/ui";
import { getServer, setServer, clearServer, probe, isNative } from "../lib/server";
import { Close } from "./Icons";

// Android app (and any non-local UI): tell it where your CYBERSIGIL server lives.
export default function ConnectionPanel() {
  const open = useUI((s) => s.connOpen);
  const set = useUI((s) => s.setConn);
  const saved = getServer();
  const [url, setUrl] = useState(saved.url || "");
  const [key, setKey] = useState(saved.key || "");
  const [state, setState] = useState({ busy: false, msg: "", ok: false });

  const connect = async (e) => {
    e.preventDefault();
    let u = url.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = "http://" + u;
    setState({ busy: true, msg: "Reaching the server…", ok: false });
    try {
      await probe(u, key);
      setServer({ url: u, key });
      setState({ busy: false, msg: "Connected. Reloading…", ok: true });
      setTimeout(() => location.reload(), 500);
    } catch (err) {
      setState({
        busy: false,
        ok: false,
        msg: `${err.message || "Could not connect"}. Is the server running, and is this phone on the same Wi-Fi?`,
      });
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-4"
          onClick={() => set(false)}
        >
          <motion.form
            onSubmit={connect}
            initial={{ y: 16, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            onClick={(e) => e.stopPropagation()}
            className="glass relative w-full max-w-md rounded-2xl p-6 shadow-[0_0_60px_-20px_rgb(var(--accent))]"
          >
            <button type="button" className="btn-ghost absolute right-4 top-4" onClick={() => set(false)} aria-label="Close">
              <Close size={16} />
            </button>
            <h2 className="chrome-text font-blackletter text-3xl">Use another server</h2>
            <p className="mt-2 text-sm leading-6 text-chrome/60">
              {isNative()
                ? "You don't need this: the app already has its own built-in engine. Only use it if you'd rather stream through your own CYBERSIGIL server (Windows app with Phone access, or Docker)."
                : "Point this app at a different CYBERSIGIL server."}
            </p>
            <label className="meta mt-5 block">Server address</label>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="192.168.1.20:17845"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="mt-1 w-full rounded-lg border border-line bg-white/5 px-3 py-2 font-mono text-sm outline-none focus:border-accent/70"
            />
            <label className="meta mt-4 block">Access key (only if the server has one)</label>
            <input
              value={key}
              onChange={(e) => setKey(e.target.value)}
              type="password"
              className="mt-1 w-full rounded-lg border border-line bg-white/5 px-3 py-2 font-mono text-sm outline-none focus:border-accent/70"
            />
            {state.msg && <div className={`mt-3 text-xs leading-5 ${state.ok ? "text-accent" : "text-red-300"}`}>{state.msg}</div>}
            <div className="mt-5 flex flex-wrap gap-3">
              <button className="btn-chrome" disabled={state.busy || !url.trim()}>
                {state.busy ? "Connecting…" : "Connect"}
              </button>
              {saved.url && (
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => {
                    clearServer();
                    location.reload();
                  }}
                >
                  Forget server
                </button>
              )}
              <button type="button" className="btn-outline" onClick={() => set(false)}>
                Cancel
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
