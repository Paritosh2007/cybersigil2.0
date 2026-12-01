import { SigilDivider } from "../components/Sigils";

export default function ViewHeader({ kicker, title, meta, art, actions, round = false }) {
  return (
    <header className="mb-6">
      <div className="flex items-end gap-6 max-md:flex-col max-md:items-start max-md:gap-4">
        {art && (
          <div className={`h-40 w-40 max-md:h-28 max-md:w-28 shrink-0 overflow-hidden border border-line ${round ? "rounded-full" : "rounded-xl"}`}>
            {art}
          </div>
        )}
        <div className="min-w-0 flex-1 pb-1">
          {kicker && <div className="meta mb-2">{kicker}</div>}
          {title}
          {meta && <div className="meta mt-2">{meta}</div>}
          {actions && <div className="mt-4 flex flex-wrap items-center gap-3">{actions}</div>}
        </div>
      </div>
      <SigilDivider className="mt-6 opacity-80" />
    </header>
  );
}

export function Empty({ children }) {
  return <div className="meta py-16 text-center leading-7">{children}</div>;
}
