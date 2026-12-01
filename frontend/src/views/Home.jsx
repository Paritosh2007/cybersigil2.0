import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { getShelves } from "../lib/recs";
import { useLibrary } from "../lib/store";
import { topArtists, topTags, tagLabel } from "../lib/taste";
import { greeting } from "../lib/util";
import SigilVisualizer from "../components/Visualizer";
import { SigilSpinner, SigilDivider } from "../components/Sigils";
import { Shelf, TrackCard, AlbumCard } from "../components/Cards";
import Magnetic from "../components/Magnetic";
import { Refresh } from "../components/Icons";
import { Empty } from "./ViewHeader";
import { useOffline } from "../lib/offline";

function TasteSignature() {
  const taste = useLibrary((s) => s.taste);
  const resetTaste = useLibrary((s) => s.resetTaste);
  const arts = topArtists(taste, 6);
  const tags = topTags(taste, 6);
  const max = Math.max(1, ...arts.map((a) => a.w));
  if (!arts.length) return null;
  return (
    <section className="mb-10">
      <div className="mb-3 flex items-end justify-between px-1">
        <div>
          <h2 className="font-display text-xl font-bold tracking-wide md:text-2xl">Taste Signature</h2>
          <div className="meta mt-1">{taste.events} listening events weighed</div>
        </div>
        <button
          onClick={() => window.confirm("Forget everything the sigil has learned about your taste?") && resetTaste()}
          className="font-mono text-[10px] uppercase tracking-widest text-chrome/40 hover:text-white"
        >
          Reset
        </button>
      </div>
      <SigilDivider className="mb-4 opacity-70" />
      <div className="grid gap-6 md:grid-cols-2">
        <div className="glass rounded-xl p-4">
          <div className="meta mb-3">Artists</div>
          <div className="space-y-2">
            {arts.map((a) => (
              <div key={a.name} className="flex items-center gap-3">
                <div className="w-32 truncate text-sm">{a.name}</div>
                <div className="h-1 flex-1 rounded bg-white/10">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${(a.w / max) * 100}%` }}
                    transition={{ duration: 0.8, ease: "easeOut" }}
                    className="h-full rounded"
                    style={{ background: "linear-gradient(90deg,#8A93A3,#FFFFFF)" }}
                  />
                </div>
                <div className="w-10 text-right font-mono text-[10px] text-chrome/45">{a.w.toFixed(1)}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="glass rounded-xl p-4">
          <div className="meta mb-3">Tags (era · mood)</div>
          {tags.length ? (
            <div className="flex flex-wrap gap-2">
              {tags.map((t) => (
                <span key={t.tag} className="rounded-full border border-line px-3 py-1 font-mono text-[11px] text-chrome/80">
                  {tagLabel(t.tag)} <span className="text-chrome/40">{t.w.toFixed(1)}</span>
                </span>
              ))}
            </div>
          ) : (
            <div className="text-xs text-chrome/40">Tags appear as the sigil reads eras and moods from your tracks.</div>
          )}
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  const [state, setState] = useState({ loading: true, shelves: [], cold: false, error: null });
  const events = useLibrary((s) => s.taste.events);
  const online = useOffline((s) => s.online);
  const saved = useOffline((s) => s.items);
  const savedTracks = Object.values(saved).sort((a, b) => b.at - a.at).map((i) => i.track);

  const load = useCallback(async (force) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const r = await getShelves(force);
      setState({ loading: false, shelves: r.shelves, cold: r.cold, error: null });
    } catch (e) {
      setState({ loading: false, shelves: [], cold: false, error: e.message });
    }
  }, []);

  useEffect(() => {
    if (online) load(false); // offline: skip the network shelves, show the vault instead
  }, [load, online]);

  return (
    <div>
      <section className="hero-bg scanlines relative mb-8 flex items-center justify-between gap-6 overflow-hidden rounded-2xl border border-line p-8 max-md:flex-col max-md:items-start max-md:gap-3 max-md:p-5">
        <div className="relative z-10 max-w-xl">
          <div className="meta mb-3">{greeting()}</div>
          <h1 className="font-blackletter text-4xl leading-[1.05] tracking-wide md:text-6xl">
            <span data-text="Sound without" className="glitch chrome-text">Sound without</span>
            <br />
            <span data-text="interruption." className="glitch chrome-text">interruption.</span>
          </h1>
          <p className="mt-4 max-w-md text-sm leading-6 text-chrome/60 max-md:mt-2 max-md:line-clamp-2">
            {events > 0
              ? "The sigil is learning you. Every play, skip, replay and like reshapes what surfaces below."
              : "Play a few tracks and the sigil will begin to learn your taste. Until then, here is what is moving."}
          </p>
          <div className="mt-5">
            <Magnetic>
              <button className="btn-outline" onClick={() => load(true)} disabled={state.loading}>
                <Refresh size={14} /> Re-read taste
              </button>
            </Magnetic>
          </div>
        </div>
        <SigilVisualizer yieldToNowPlaying className="w-[64%] shrink-0 max-md:w-[46%] max-md:self-center md:w-[300px] lg:w-[340px]" />
      </section>

      {!online && (
        <Shelf title="Saved offline" subtitle={savedTracks.length ? "Plays with no connection" : "Nothing downloaded yet"}>
          {savedTracks.map((t, i) => (
            <TrackCard key={t.videoId} track={t} list={savedTracks} i={i} />
          ))}
        </Shelf>
      )}

      {online && state.loading && (
        <div className="flex flex-col items-center gap-3 py-16">
          <SigilSpinner size={56} />
          <div className="meta">Consulting the archive</div>
        </div>
      )}
      {online && state.error && <Empty>{state.error}</Empty>}

      {online && !state.loading && (
        <>
          {state.cold && (
            <div className="meta mb-6 px-1">Cold start — these shelves are trending picks, not yet personal.</div>
          )}
          {state.shelves.map((shelf, si) => (
            <Shelf key={shelf.id} title={shelf.title} subtitle={shelf.subtitle} i={si}>
              {shelf.tracks.map((t, i) => (
                <TrackCard key={t.videoId} track={t} list={shelf.tracks} i={i} />
              ))}
              {(shelf.albums || []).map((al, i) => (
                <AlbumCard key={al.browseId} album={al} i={i} />
              ))}
            </Shelf>
          ))}
          <TasteSignature />
        </>
      )}
    </div>
  );
}
