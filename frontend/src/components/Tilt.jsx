import { useRef } from "react";
import { getFx } from "../lib/fx";

// 3-D tilt + moving glare, driven by CSS variables written straight to the element
// (no React state, no re-render). Put it on the artwork box inside a `.group` card.
export default function Tilt({ children, className = "", max = 10 }) {
  const ref = useRef(null);
  const raf = useRef(0);
  const move = (e) => {
    if (getFx() === 0 || e.pointerType === "touch") return;
    const el = ref.current;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      el.style.setProperty("--rx", `${((0.5 - py) * max).toFixed(2)}deg`);
      el.style.setProperty("--ry", `${((px - 0.5) * max).toFixed(2)}deg`);
      el.style.setProperty("--gx", `${(px * 100).toFixed(1)}%`);
      el.style.setProperty("--gy", `${(py * 100).toFixed(1)}%`);
    });
  };
  const leave = () => {
    cancelAnimationFrame(raf.current);
    const el = ref.current;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
  };
  return (
    <div ref={ref} onPointerMove={move} onPointerLeave={leave} className={`tilt ${className}`}>
      {children}
      <div className="tilt-glare" />
    </div>
  );
}
