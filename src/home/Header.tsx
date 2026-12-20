import { useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import { site } from "../config/site";
import { BookingLink, Wordmark } from "./Elements";

export function Header() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    const stage = document.getElementById("home")!;
    const update = () => {
      const {top, bottom} = stage.getBoundingClientRect();
      const filmActive = stage.hasAttribute("data-film");
      header.current?.classList.toggle("fn-solid", filmActive ? bottom <= 110 : top < -20);
    };
    const observer = new IntersectionObserver(update, { rootMargin: "-109px 0px 0px" });
    observer.observe(stage);
    // The still scrolls with the page. Back the nav before the heading passes underneath it.
    const start = new IntersectionObserver(update, {rootMargin: "20px 0px 0px"});
    start.observe(stage.querySelector(".fn-start")!);
    const state = new MutationObserver(update);
    state.observe(stage, { attributes: true, attributeFilter: ["data-film"] });
    update();
    const media = matchMedia("(min-width: 901px)");
    const close = () => setOpen(false);
    const outside = (e: Event) => { if (!header.current?.contains(e.target as Node)) close(); };
    media.addEventListener("change", close);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      observer.disconnect();
      start.disconnect();
      state.disconnect();
      media.removeEventListener("change", close);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, []);

  return <>
    <a className="fn-skip" href="#services">Skip to services</a>
    <header ref={header} className="fn-header" data-open={open}
      onKeyDown={e => { if (e.key === "Escape" && open) { setOpen(false); toggle.current?.focus(); } }}
      onClick={e => { if ((e.target as Element).closest("a")) setOpen(false); }}>
      <div className="fn-wrap fn-bar">
        <Wordmark />
        <BookingLink />
        <button className="fn-burger" aria-label={open ? "Close menu" : "Open menu"} ref={toggle}
          type="button" aria-expanded={open} aria-controls="fn-navigation" onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
        <nav id="fn-navigation" aria-label="Main navigation">
          {site.navigation.map(link => <a key={link.id} href={"#" + link.id}>{link.label}</a>)}
        </nav>
      </div>
    </header>
  </>;
}
