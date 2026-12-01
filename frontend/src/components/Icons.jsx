const base = (size, className) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  className,
});

const mk = (children, filled = false) =>
  function Icon({ size = 20, className = "" }) {
    const p = base(size, className);
    if (filled) {
      p.fill = "currentColor";
      p.strokeWidth = 1;
    }
    return <svg {...p}>{children}</svg>;
  };

export const Play = mk(<path d="M7 4.5 19 12 7 19.5Z" />, true);
export const Pause = mk(
  <>
    <rect x="6" y="4.5" width="4" height="15" rx="1" />
    <rect x="14" y="4.5" width="4" height="15" rx="1" />
  </>,
  true
);
export const Next = mk(
  <>
    <path d="M6 5 16 12 6 19Z" />
    <path d="M19 5v14" fill="none" strokeWidth="1.8" />
  </>,
  true
);
export const Prev = mk(
  <>
    <path d="M18 5 8 12l10 7Z" />
    <path d="M5 5v14" fill="none" strokeWidth="1.8" />
  </>,
  true
);
export const Shuffle = mk(
  <>
    <path d="M3 7h3.5c3 0 4.5 2 6 5s3 5 6 5H21M3 17h3.5c1.4 0 2.5-.5 3.4-1.4M13.6 8.4C14.6 7.5 15.7 7 17.5 7H21" />
    <path d="m18.5 4 2.5 3-2.5 3M18.5 14l2.5 3-2.5 3" />
  </>
);
export const Repeat = mk(
  <>
    <path d="m17 2 4 4-4 4" />
    <path d="M3 11V9a3 3 0 0 1 3-3h15" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v2a3 3 0 0 1-3 3H3" />
  </>
);
export const RepeatOne = mk(
  <>
    <path d="m17 2 4 4-4 4" />
    <path d="M3 11V9a3 3 0 0 1 3-3h15" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v2a3 3 0 0 1-3 3H3" />
    <path d="M11 10h1.2v4" />
  </>
);
export const Volume = mk(
  <>
    <path d="M11 5 6 9H3v6h3l5 4Z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
  </>
);
export const Mute = mk(
  <>
    <path d="M11 5 6 9H3v6h3l5 4Z" />
    <path d="m22 9-6 6M16 9l6 6" />
  </>
);
export const QueueIcon = mk(
  <>
    <path d="M3 6h14M3 12h14M3 18h8" />
    <path d="m15 15 6 3.5-6 3.5Z" />
  </>
);
export const Plus = mk(<path d="M12 5v14M5 12h14" />);
export const Search = mk(
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20.5 20.5-4.3-4.3" />
  </>
);
export const HomeIcon = mk(
  <>
    <path d="m3 11 9-8 9 8" />
    <path d="M5 10v10h5v-6h4v6h5V10" />
  </>
);
export const Trash = mk(
  <>
    <path d="M3 6h18M8 6V4h8v2" />
    <path d="m6 6 1 14h10l1-14" />
  </>
);
export const Grip = mk(
  <>
    <circle cx="9" cy="6" r="1" fill="currentColor" />
    <circle cx="15" cy="6" r="1" fill="currentColor" />
    <circle cx="9" cy="12" r="1" fill="currentColor" />
    <circle cx="15" cy="12" r="1" fill="currentColor" />
    <circle cx="9" cy="18" r="1" fill="currentColor" />
    <circle cx="15" cy="18" r="1" fill="currentColor" />
  </>
);
export const Close = mk(<path d="m6 6 12 12M18 6 6 18" />);
export const Expand = mk(
  <>
    <path d="M4 14v6h6M20 10V4h-6M20 4l-7 7M4 20l7-7" />
  </>
);
export const Refresh = mk(
  <>
    <path d="M21 12a9 9 0 1 1-3-6.7" />
    <path d="M21 3v6h-6" />
  </>
);
export const Disc = mk(
  <>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="2.5" />
  </>
);
export const Back = mk(<path d="m15 5-7 7 7 7" />);
export const PlayNext = mk(
  <>
    <path d="M4 6h10M4 12h10M4 18h6" />
    <path d="M18 9v6M15 12h6" />
  </>
);
export const Check = mk(<path d="m5 12.5 4.5 4.5L19 7" />);
export const Download = mk(
  <>
    <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" />
    <path d="M5 19h14" />
  </>
);
export const WifiOff = mk(
  <>
    <path d="M3 3l18 18" />
    <path d="M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 3.2-2M10.7 5.1A14 14 0 0 1 22 9M2 9a14 14 0 0 1 3-2.2M12 20h.01" />
  </>
);
export const Server = mk(
  <>
    <rect x="3.5" y="4" width="17" height="6.5" rx="1.5" />
    <rect x="3.5" y="13.5" width="17" height="6.5" rx="1.5" />
    <path d="M7 7.2h.01M7 16.8h.01" />
  </>
);
export const Dots = mk(
  <>
    <circle cx="12" cy="5.5" r="1.4" fill="currentColor" />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" />
    <circle cx="12" cy="18.5" r="1.4" fill="currentColor" />
  </>
);
export const ChevronDown = mk(<path d="M6 9.5 12 15.5 18 9.5" />);
export const Library = mk(
  <>
    <path d="M5 4v16M10 4v16" />
    <path d="M14.5 5.5 19 4.5l2 15-4.5 1z" />
  </>
);
