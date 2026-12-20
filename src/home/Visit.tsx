import { SiteImage } from "@/components/SiteImage";
import { useEffect, useState } from "react";
import { ArrowUp, Clock3, MapPin, Phone } from "lucide-react";
import { site, type Artist, type Week } from "../config/site";
import { BookingLink, Heading, SectionLabel, Wordmark } from "./Elements";

const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const time = (m: number) => (Math.floor(m / 60) % 12 || 12) + (m % 60 ? ":" + String(m % 60).padStart(2, "0") : "") + (m < 720 ? " AM" : " PM");
function hoursLine(hours: Week[number]) {
  return hours ? time(hours.start) + "–" + time(hours.end) : "Closed";
}
function weeklyHours() {
  const groups: { from: number; to: number; label: string }[] = [];
  for (const day of [1,2,3,4,5,6,0]) {
    const label = hoursLine(site.hours[day]);
    const last = groups.at(-1);
    if (last?.label === label) last.to = day;
    else groups.push({ from: day, to: day, label });
  }
  return groups.map(({from,to,label}) => <div key={from}>
    <dt>{days[from]}{from !== to && "–" + days[to]}</dt><dd>{label}</dd>
  </div>);
}

const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: site.timeZone, hour: "numeric", minute: "2-digit",
});
const local = new Intl.DateTimeFormat("en-CA", {
  timeZone: site.timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  weekday: "long", hourCycle: "h23", hour: "2-digit", minute: "2-digit",
});
function LocalTime({ artists, managed }: { artists: Artist[]; managed: boolean }) {
  const [now, setNow] = useState<Date>();
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = setInterval(tick, 15000);
    document.addEventListener("visibilitychange", tick);
    tick();
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, []);
  const parts = Object.fromEntries(local.formatToParts(now || 0).map(p => [p.type, p.value]));
  const minute = Number(parts.hour) * 60 + Number(parts.minute);
  const weekday = days.indexOf(parts.weekday);
  const shift = site.hours[weekday];
  const date = [parts.year, parts.month, parts.day].join("-");
  const open = shift && minute >= shift.start && minute < shift.end;
  const today = managed && shift && artists.filter(a => a.overrides && date in a.overrides ? a.overrides[date] : a.weekly[weekday]).map(a => a.name).join(", ");
  return <>
    <div className="fn-clock"><Clock3 size={21}/>{site.location}{now && <span>· {clock.format(now)}</span>}
      {now && site.verified.hours && <span>· {open ? "Open now" : "Closed"}</span>}
    </div>
    {now && site.verified.hours && today && <p>Working today · {today}</p>}
  </>;
}

export function Salon({ image, artists, managed }: { image?: string; artists: Artist[]; managed: boolean }) {
  const { salon } = site;
  return <section className="fn-section fn-wrap" id="salon">
    <SectionLabel index={1}>{salon.label}</SectionLabel>
    <div className="fn-pair">
      <SiteImage className="fn-editorial" src={image || site.media.salon} alt={image ? "" : salon.alt} loading="lazy" />
      <div>
        <Heading data={salon} />
        <p>{salon.text}</p>
        <LocalTime artists={artists} managed={managed}/>
      </div>
    </div>
  </section>;
}

export function Visit({ image }: { image?: string }) {
  const { visit } = site;
  return <section className="fn-section fn-wrap fn-pair" id="visit">
    <div>
      <SectionLabel index={6}>{visit.label}</SectionLabel>
      <Heading data={visit} />
      <address>
        <a href={site.directions}><MapPin/>{site.address}</a>
        <a href={site.tel}><Phone/>{site.phone}</a>
        {site.email && <a href={"mailto:" + site.email}>{site.email}</a>}
        {site.instagram && <a href={site.instagram}>Instagram</a>}
        <div><Clock3/><dl>{weeklyHours()}</dl></div>
        {!site.verified.hours && <em>{visit.notice}</em>}
      </address>
      <div className="fn-actions">
        <a className="fn-button" href={site.directions}><MapPin size={19}/>{visit.directions}</a>
        <BookingLink outline />
      </div>
    </div>
    <SiteImage className="fn-editorial" src={image || site.media.visit} alt={image ? "" : visit.alt} loading="lazy" />
  </section>;
}

export function Footer() {
  return <footer className="fn-footer">
    <div className="fn-wrap"><Wordmark compact/><a href="#home">{site.top}<ArrowUp size={18}/></a></div>
  </footer>;
}
