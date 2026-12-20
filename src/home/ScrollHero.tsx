import { useEffect, useRef } from "react";
import { ArrowDown } from "lucide-react";
import { site } from "../config/site";
import { BookingLink, Spark } from "./Elements";

declare const __FENDI_MEDIA__: string[];
const portrait = "(max-width: 1150px) and (orientation: portrait)";
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const hasFilm = (media: typeof site.media.desktop) =>
  __FENDI_MEDIA__.includes(media.film) && __FENDI_MEDIA__.includes(media.poster);
const reserveFilmSpace = hasFilm(site.media.desktop) && hasFilm(site.media.mobile);

// A refresh or a return from booking can start below the hero. Keep the
// same content onscreen when adding or removing the video's scroll distance.
function setStage(section: HTMLElement, mode?: "loading" | "switching") {
  const before = section.getBoundingClientRect().bottom;
  section.removeAttribute("data-film-pending");
  if (mode) section.dataset.film = mode;
  else delete section.dataset.film;
  if (before > 0 || !section.isConnected) return;
  const shift = section.getBoundingClientRect().bottom - before;
  if (Math.abs(shift) > 0.5) window.scrollBy({ top: shift, behavior: "instant" });
}

function attachFilm(section: HTMLElement, mobile: boolean, resume: number | null) {
  const media = mobile ? site.media.mobile : site.media.desktop;
  if (!hasFilm(media)) return;

  const video = section.querySelector("video")!;
  const captions = Array.from(section.querySelectorAll<HTMLElement>(".fn-caption"));
  const progressLine = section.querySelector<HTMLElement>(".fn-progress")!;
  const opening = section.querySelector<HTMLElement>(".fn-intro-light")!;
  const entry = section.querySelector<HTMLElement>(".fn-entry-light")!;
  const closeup = section.querySelector<HTMLElement>(".fn-detail-light")!;
  const fade = section.querySelector<HTMLElement>(".fn-fade")!;
  const controller = new AbortController();
  const { signal } = controller;
  let url = "";
  let frame = 0;
  let shown: number | null = null;
  let visible = false;
  let ready = false;
  let primed = false;

  const wake = () => {
    if (!frame && ready && visible && !document.hidden && !signal.aborted) frame = requestAnimationFrame(render);
  };
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  function render() {
    frame = 0;
    if (!visible || document.hidden || signal.aborted) return;
    const { top, height } = section.getBoundingClientRect();
    const progress = clamp(-top / Math.max(1, height - window.innerHeight));
    section.dataset.progress = String(progress);
    const target = Math.min(progress / 0.86, 1) * video.duration;
    shown = shown === null ? target : shown + (target - shown) * 0.22;
    if (Math.abs(target - shown) < 0.004) shown = target;
    if (video.readyState >= 2 && !video.seeking && Math.abs(video.currentTime - shown) > 0.02) {
      video.currentTime = shown;
    }
    progressLine.style.transform = "scaleX(" + progress + ")";
    fade.style.opacity = String(clamp((progress - 0.96) / 0.04));
    const time = shown * 10 / video.duration;
    opening.style.opacity = String(clamp((2.1 - time) / .44));
    entry.style.opacity = String(Math.min(clamp((time - 1.62) / .44), clamp((4.24 - time) / .42)));
    closeup.style.opacity = String(clamp((time - 4.08) / .38));
    captions.forEach((node, index) => {
      const { start, end } = site.captions[index];
      const alpha = Math.min(index ? clamp((time - start) / 0.25) : 1, clamp((end - time) / 0.2));
      node.style.opacity = String(alpha);
      node.style.transform = "translateY(" + (1 - alpha) * 14 + "px)";
      node.inert = alpha < 0.75 || progress > 0.99;
    });
    if (shown !== target) wake();
  }

  function stop() {
    if (signal.aborted) return;
    controller.abort();
    clearTimeout(timeout);
    observer.disconnect();
    cancelAnimationFrame(frame);
    video.pause();
    video.removeAttribute("src");
    video.removeAttribute("poster");
    video.load();
    if (url) URL.revokeObjectURL(url);
    setStage(section);
    section.removeAttribute("data-progress");
    for (const layer of [opening, entry, closeup]) layer.style.removeProperty("opacity");
    captions.forEach((node, i) => {
      node.style.removeProperty("opacity");
      node.style.removeProperty("transform");
      node.inert = i !== captions.length - 1;
    });
    fade.style.opacity = "0";
    progressLine.style.transform = "scaleX(0)";
  }

  const timeout = window.setTimeout(stop, 20000);
  video.muted = true;
  video.poster = media.poster;
  captions.forEach((node, i) => { node.inert = i !== 0; });
  setStage(section, resume === null ? "loading" : "switching");
  if (resume !== null) {
    section.dataset.progress = String(resume);
    window.scrollTo({top: resume * (section.offsetHeight - window.innerHeight), behavior: "instant"});
  }
  observer.observe(section);
  video.addEventListener("error", stop, { signal });
  video.addEventListener("loadeddata", () => {
    if (!Number.isFinite(video.duration) || video.duration <= 0) return stop();
    clearTimeout(timeout);
    // Keep the film available if the visitor skipped ahead before it decoded.
    // The observer starts rendering when the hero re-enters the viewport.
    ready = true;
    section.dataset.film = "ready";
    wake();
  }, { once: true, signal });
  video.addEventListener("seeked", wake, { signal });
  video.addEventListener("canplay", wake, { signal });
  window.addEventListener("scroll", wake, { passive: true, signal });
  window.addEventListener("resize", wake, { signal });
  document.addEventListener("visibilitychange", wake, { signal });
  section.addEventListener("touchstart", () => {
    if (!url || primed) return;
    primed = true;
    void video.play().then(() => { video.pause(); wake(); }).catch(() => {});
  }, { passive: true, signal });

  void fetch(media.film, { signal }).then(response => {
    if (!response.ok) throw new Error("Film unavailable");
    return response.blob();
  }).then(blob => {
    if (signal.aborted) return;
    url = URL.createObjectURL(blob);
    video.src = url;
    video.load();
  }).catch(stop);
  return stop;
}

export function ScrollHero({ image }: { image?: string }) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const mobile = matchMedia(portrait);
    const reduced = matchMedia("(prefers-reduced-motion: reduce), (prefers-reduced-data: reduce)");
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    let stop: (() => void) | undefined;
    let previous = "";
    function configure() {
      const mode = reduced.matches || connection?.saveData ? "still" : mobile.matches ? "mobile" : "desktop";
      if (previous === mode) return;
      previous = mode;
      const node = section.current!;
      const progress = Number(node.dataset.progress);
      const resume = Number.isFinite(progress) && progress < 1 && node.getBoundingClientRect().bottom > 0 ? progress : null;
      stop?.();
      stop = mode === "still" ? undefined : attachFilm(node, mobile.matches, resume);
      if (!stop) {
        setStage(node);
        if (resume !== null) node.scrollIntoView({ behavior: "instant" });
      }
    }
    configure();
    const observers = [mobile, reduced, connection];
    observers.forEach(m => m?.addEventListener("change", configure));
    return () => {
      observers.forEach(m => m?.removeEventListener("change", configure));
      stop?.();
    };
  }, []);

  return <section id="home" className="fn-hero" ref={section} aria-label={site.name}
    data-film-pending={reserveFilmSpace ? "" : undefined}>
    <span className="fn-start" aria-hidden />
    <div className="fn-stage">
      <picture>
        <source media={portrait} srcSet={image || site.media.mobile.still} />
        <img className="fn-still" alt="" src={image || site.media.desktop.still} fetchPriority="high" />
      </picture>
      <video muted playsInline preload="auto" aria-hidden="true" />
      <div className="fn-light">
        <div className="fn-intro-light" />
        <div className="fn-entry-light" />
        <div className="fn-detail-light" />
      </div>
      <div className="fn-frame" aria-hidden><i/><i/><i/><i/></div>
      <div className="fn-wrap fn-script">
        {site.captions.map(({text, emphasis, sub, italic}, index) => (
          <div className={"fn-caption fn-scene-" + index} key={text} inert={!emphasis}>
            {emphasis ? <h1>{text} <em>{emphasis}<span aria-hidden><Spark/><Spark/></span></em></h1>
              : <p className="fn-title">{italic && text.endsWith(italic)
                  ? <>{text.slice(0, -italic.length)}<em>{italic}</em></> : text}</p>}
            {sub && <p className="fn-sub">{sub}</p>}
            {index === 0 && <a className="fn-fast-forward" href="#services" aria-label="Skip to services">
              <ArrowDown aria-hidden size={24}/>
            </a>}
            {emphasis && <div className="fn-actions">
              <BookingLink />
              <a href="#services" className="fn-button fn-outline">{site.explore}<ArrowDown aria-hidden size={20}/></a>
            </div>}
          </div>
        ))}
      </div>
      <div className="fn-progress" />
      <div className="fn-fade" />
    </div>
  </section>;
}

export function Ribbons() {
  return <div className="fn-ribbons" aria-hidden>
    <div>{site.ribbons.map(item => <span key={item}><Spark/>{item}</span>)}</div>
  </div>;
}
