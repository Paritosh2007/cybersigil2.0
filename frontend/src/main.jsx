import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { restoreLibrary } from "./lib/persist";
import { getServer, setServer } from "./lib/server";

// The desktop shell opens http://127.0.0.1:port/?k=<key> when "Phone access" is on.
// Keep the key for API calls and remove it from the address bar.
const kParam = new URLSearchParams(location.search).get("k");
if (kParam) {
  setServer({ url: getServer().url || "", key: kParam });
  history.replaceState(null, "", location.pathname + location.hash);
}

// The persisted store hydrates synchronously on import, so restore any backup first.
async function boot() {
  await restoreLibrary();
  const [{ default: App }, { useLibrary }, { startBackup }] = await Promise.all([
    import("./App.jsx"),
    import("./lib/store"),
    import("./lib/persist"),
  ]);
  startBackup(useLibrary);
  ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
boot();
