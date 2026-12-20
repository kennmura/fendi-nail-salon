import { SiteImage } from "@/components/SiteImage";
import { ArrowLeft, ArrowRight, ArrowUpRight, X } from "lucide-react";
import { useRef, useState } from "react";
import { site, type Look } from "../config/site";
import { Heading, SectionLabel } from "./Elements";

const { portfolio } = site;
export function Gallery({ looks, tryLook }: { looks: Look[]; tryLook?: string }) {
  const [index, setIndex] = useState(0);
  const lightbox = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const change = (by: number) => setIndex(i => (i + by + looks.length) % looks.length);
  const current = looks[index];
  const action = <a className="fn-button fn-cream" href={tryLook} onClick={() => lightbox.current?.close()}>
    {portfolio.action}<ArrowUpRight aria-hidden size={20} />
  </a>;
  return <section className="fn-wrap fn-section" id="gallery">
    <SectionLabel index={4}>{portfolio.label}</SectionLabel>
    <Heading data={portfolio} />
    <p className="fn-inspiration">{portfolio.notice}</p>
    <div className="fn-grid">
      {looks.map((look, i) => <div key={look.id} className="fn-look">
        <button className="fn-photo" type="button" aria-label={"View " + look.name}
          onClick={e => {
            opener.current = e.currentTarget;
            setIndex(i);
            lightbox.current?.showModal();
          }}>
          <SiteImage loading="lazy" src={look.image} alt={look.name} />
        </button>
        {look.id === portfolio.featured && tryLook && action}
      </div>)}
    </div>
    <dialog className="fn-lightbox" ref={lightbox} aria-label={portfolio.label}
      onClose={() => opener.current?.focus({ preventScroll: true })}
      onClick={e => { if (e.target === e.currentTarget) lightbox.current?.close(); }}
      onKeyDown={e => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          change(e.key === "ArrowRight" ? 1 : -1);
        }
      }}>
      <div>
        <button type="button" className="fn-circle fn-exit" aria-label="Close gallery" onClick={() => lightbox.current?.close()}><X/></button>
        <div className="fn-enlarged"
          onTouchStart={e => {
            const t = e.touches[0];
            touch.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
          }}
          onTouchEnd={e => {
            if (!touch.current) return;
            const dx = e.changedTouches[0].clientX - touch.current.x;
            const dy = e.changedTouches[0].clientY - touch.current.y;
            if (Math.abs(dx) > Math.max(45, Math.abs(dy))) change(dx > 0 ? -1 : 1);
            touch.current = null;
          }}>
          <SiteImage key={current.id} src={current.image} alt={current.name} loading="lazy" />
          {current.id === portfolio.featured && tryLook && action}
        </div>
        <div className="fn-caption-bar">
          <button type="button" className="fn-circle" aria-label="Previous design" onClick={() => change(-1)}><ArrowLeft/></button>
          <div aria-live="polite"><small>{current.managed ? site.name : portfolio.notice} · {index + 1} / {looks.length}</small>{current.name}</div>
          <button type="button" className="fn-circle" aria-label="Next design" onClick={() => change(1)}><ArrowRight/></button>
        </div>
      </div>
    </dialog>
  </section>;
}
