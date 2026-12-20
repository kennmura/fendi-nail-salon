"use client";
import { SiteImage } from "@/components/SiteImage";
import { useEffect } from "react";
import { ArrowUpRight } from "lucide-react";
import RememberedAppointments from "@/components/RememberedAppointments";
import { site, type Artist, type Service, type Look } from "../config/site";
import { Header } from "./Header";
import { ScrollHero, Ribbons } from "./ScrollHero";
import { BookingLink, Heading, SectionLabel } from "./Elements";
import { Gallery } from "./Gallery";
import { Salon, Visit, Footer } from "./Visit";

type Photos = Record<string, string>;
type Props = {
  photos: Photos; services: Service[]; artists: Artist[]; managed: boolean; looks: Look[];
};
const { menu, team, portfolio, preview, booking } = site;
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: site.currency, minimumFractionDigits: 0 });

function bookingFor(query: { service: string; look?: string } | { staff: string }) {
  return booking.href + "?" + new URLSearchParams(query);
}

function Menu({ services, photos, managed }: Pick<Props, "services" | "photos" | "managed">) {
  return <section className="fn-section fn-wrap" id="services">
    <SectionLabel index={2}>{menu.label}</SectionLabel>
    <Heading data={menu} />
    <div className="fn-services">
      {menu.features.map(({ id, image, slot }) => {
        const service = services.find(s => s.id === id);
        return service && <a key={id} className="fn-tile" href={bookingFor({ service: id })}>
          <span className="fn-photo"><SiteImage loading="lazy" src={photos[slot] || image} alt="" /></span>
          <span className="fn-tile-title">{service.name}<ArrowUpRight aria-hidden /></span>
        </a>;
      })}
    </div>
    <div className="fn-price-list">
      {(!managed || !site.verified.services) && <p>{menu.notice}</p>}
      {!services.length && <p>{site.unavailable}</p>}
      {services.map(({ id, name, minutes, price }) => (
        <a key={id} href={bookingFor({ service: id })}>
          <span>{name}</span><span>{minutes} min</span><span>{currency.format(price)}</span><ArrowUpRight aria-hidden />
        </a>
      ))}
    </div>
  </section>;
}

function Artists({ artists, managed }: Pick<Props, "artists" | "managed">) {
  return <section className="fn-section fn-sage" id="artists">
    <div className="fn-wrap">
      <SectionLabel index={3}>{team.label}</SectionLabel>
      <div className="fn-team-title">
        <Heading data={team} />
        {(!managed || !site.verified.artists || !site.verified.schedules) && <span>{team.notice}</span>}
      </div>
      <div className="fn-artists">
        {artists.map(artist => <div key={artist.id}>
          <a className="fn-tile" href={bookingFor({ staff: artist.id })}>
            <span className="fn-photo"><SiteImage loading="lazy" src={artist.image} alt=""/></span>
            <span className="fn-tile-title">{artist.name}<ArrowUpRight aria-hidden /></span>
            <span>{artist.specialty}</span>
            <small>{weekdays.filter((_, day) => artist.weekly[day]).join(" · ")}</small>
          </a>
          {artist.profile && <a href={artist.profile}>{site.profile}</a>}
        </div>)}
      </div>
    </div>
  </section>;
}

export default function FendiHome({ artists, services, photos, looks, managed }: Props) {
  useEffect(() => {
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("fn-enter");
        observer.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px 40px" });
    document.querySelectorAll(".fn-section").forEach(section => observer.observe(section));
    return () => observer.disconnect();
  }, []);
  const tryLook = looks.find(l => l.id === portfolio.featured && !l.managed);
  return <div className="fendi-page">
    <Header />
    <main>
      <ScrollHero image={photos.hero} />
      <Ribbons />
      <RememberedAppointments place="home" />
      <Salon artists={artists} managed={managed && site.verified.artists && site.verified.schedules} image={photos.salon}/>
      <Menu services={services} photos={photos} managed={managed}/>
      <Artists artists={artists} managed={managed}/>
      <Gallery looks={looks} tryLook={tryLook && services.some(s => s.id === portfolio.serviceId)
        ? bookingFor({ service: portfolio.serviceId, look: tryLook.id }) : undefined} />
      <section id="plan" className="fn-section fn-sage" aria-labelledby="fn-plan-label">
        <div className="fn-wrap fn-plan">
          <div id="fn-plan-label">
            <SectionLabel index={5}>{preview.section}</SectionLabel>
            <Heading data={preview}/>
          </div>
          <div className="fn-plan-actions">
            <p>{booking.intro}</p>
            <BookingLink />
            <small>{booking.notice}</small>
          </div>
        </div>
      </section>
      <Visit image={photos.visit}/>
    </main>
    <Footer />
  </div>;
}
