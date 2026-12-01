import { AnimatePresence, motion, Reorder, useDragControls } from "framer-motion";
import { usePlayer, jumpTo, removeFromQueue, reorderQueue, clearUpcoming, toggleQueue } from "../lib/player";
import { useLibrary } from "../lib/store";
import { fmtTime } from "../lib/util";
import Art from "./Art";
import { ActiveSigil, SigilDivider } from "./Sigils";
import { Close, Grip } from "./Icons";

function QueueItem({ item, i, active, playing }) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      as="div"
      value={item}
      dragListener={false}
      dragControls={controls}
      className={`group flex items-center gap-2 rounded-lg px-2 py-1.5 ${active ? "glass shimmer" : "hover:bg-white/[0.04]"}`}
      whileDrag={{ scale: 1.02, boxShadow: "0 10px 30px rgba(0,0,0,.6)", background: "#0D0D0F" }}
    >
      <div onPointerDown={(e) => controls.start(e)} className="cursor-grab touch-none p-1 text-chrome/30 hover:text-chrome" aria-label="Drag to reorder">
        <Grip size={14} />
      </div>
      <button onClick={() => jumpTo(i)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <Art src={item.track.thumbnail} className="h-9 w-9 shrink-0 rounded" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold">{item.track.title}</div>
          <div className="truncate font-mono text-[10px] text-chrome/45">
            {item.radio && <span className="mr-1 text-chrome/70">RADIO ·</span>}
            {item.track.artist}
          </div>
        </div>
      </button>
      {active ? (
        <ActiveSigil playing={playing} size={16} />
      ) : (
        <>
          <span className="font-mono text-[10px] text-chrome/35 group-hover:hidden max-md:hidden">{item.track.duration ? fmtTime(item.track.duration) : ""}</span>
          <button onClick={() => removeFromQueue(item.qid)} className="hidden text-chrome/50 hover:text-white group-hover:block max-md:block max-md:p-2" aria-label="Remove from queue">
            <Close size={14} />
          </button>
        </>
      )}
    </Reorder.Item>
  );
}

export default function QueueDrawer() {
  const open = usePlayer((s) => s.queueOpen);
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const playing = usePlayer((s) => s.playing);
  const radioLoading = usePlayer((s) => s.radioLoading);
  const autoRadio = useLibrary((s) => s.settings.autoRadio);
  const setSetting = useLibrary((s) => s.setSetting);

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ x: 420, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 420, opacity: 0 }}
          transition={{ type: "spring", stiffness: 220, damping: 26 }}
          className="glass fixed bottom-[116px] right-3 top-3 z-30 flex w-[360px] flex-col rounded-2xl p-4 max-md:inset-0 max-md:z-[70] max-md:bg-[#08080a] max-md:w-full max-md:rounded-none max-md:pt-[calc(env(safe-area-inset-top)+16px)] max-md:pb-[calc(env(safe-area-inset-bottom)+16px)]"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold tracking-wide">Queue</h3>
            <button className="btn-ghost" onClick={toggleQueue} aria-label="Close queue">
              <Close size={16} />
            </button>
          </div>
          <SigilDivider className="my-2 opacity-70" />
          <div className="mb-3 flex items-center justify-between">
            <label className="flex cursor-pointer items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-chrome/60">
              <input type="checkbox" checked={autoRadio} onChange={(e) => setSetting("autoRadio", e.target.checked)} />
              Auto-radio {radioLoading && "· fetching"}
            </label>
            <button onClick={clearUpcoming} className="font-mono text-[10px] uppercase tracking-widest text-chrome/50 hover:text-white">
              Clear
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {queue.length === 0 ? (
              <div className="meta py-8 text-center">The queue is silent</div>
            ) : (
              <Reorder.Group as="div" axis="y" values={queue} onReorder={reorderQueue} className="space-y-1">
                {queue.map((item, i) => (
                  <QueueItem key={item.qid} item={item} i={i} active={i === index} playing={playing} />
                ))}
              </Reorder.Group>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
