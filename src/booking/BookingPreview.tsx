"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { site, type Artist, type Service } from "../config/site";
import { demoDays, isAvailable, type DemoDay } from "./demo-slots";
import styles from "./BookingPreview.module.css";

type Selection = { serviceId?: string; artistId?: string; notes?: string } | null;
type Props = { selection: Selection; services: Service[]; artists: Artist[] };
type Draft = {
  source: Selection;
  step: number;
  serviceId: string;
  artistId: string;
  date: string;
  time: number | null;
  name: string;
  phone: string;
  email: string;
  notes: string;
};
const empty: Draft = {
  source: null, step: 1, serviceId: "", artistId: "", date: "", time: null,
  name: "", phone: "", email: "", notes: "",
};
const { preview } = site;
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: site.currency, minimumFractionDigits: 0 });
const fullDay = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" });
const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" });
const dayLabel = (date: string) => fullDay.format(new Date(date));
const hourLabel = (minutes: number) =>
  (Math.floor(minutes / 60) % 12 || 12) + (minutes % 60 ? ":30" : ":00") + (minutes < 720 ? " AM" : " PM");

// An explicit outside pick wins over incompatible earlier choices. Preserve the
// rest of the draft, including typed notes, without remounting the preview.
function receive(draft: Draft, { selection, services, artists }: Props): Draft {
  if (!selection) return { ...empty };
  const service = services.find(s => s.id === (selection.serviceId ?? draft.serviceId));
  const artist = artists.find(a => a.id === (selection.artistId ?? draft.artistId));
  const compatible = !service || !artist || service.staffIds.includes(artist.id);
  const serviceId = (compatible || selection.serviceId) ? service?.id ?? "" : "";
  const artistId = (compatible || selection.artistId) ? artist?.id ?? "" : "";
  const note = selection.notes;
  return {
    ...draft, source: selection, serviceId, artistId, step: serviceId && selection.artistId ? 2 : 1,
    notes: note && !draft.notes.includes(note) ? [draft.notes, note].filter(Boolean).join("\n") : draft.notes,
  };
}

function Calendar({ days, date, time, onChange }: {
  days: DemoDay[]; date: string; time: number | null;
  onChange: (date: string, time: number | null) => void;
}) {
  const active = days.find(day => day.date === date && day.times.length) ?? days.find(day => day.times.length);
  if (!active) return <p role="status">No sample times in the next 14 days. Try another artist or service.</p>;
  return (
    <>
      <div className={styles.dayHeading}>
        <strong aria-live="polite">{dayLabel(active.date)}</strong>
        <span>Watertown time</span>
      </div>
      <div className={styles.days} role="group" aria-label="Date">
        {days.map(day => (
          <button key={day.date} type="button" disabled={!day.times.length}
            aria-label={dayLabel(day.date)} aria-pressed={day.date === active.date}
            onClick={() => onChange(day.date, day.date === date ? time : null)}>
            <span>{weekday.format(new Date(day.date))}</span>
            {Number(day.date.slice(-2))}
          </button>
        ))}
      </div>
      <div className={styles.times} role="group" aria-label="Start time in Watertown">
        {active.times.map(start => (
          <button type="button" key={start} aria-pressed={date === active.date && start === time}
            onClick={() => onChange(active.date, start)}>
            {hourLabel(start)}
          </button>
        ))}
      </div>
    </>
  );
}

function ReviewRow({ label, children, edit }: { label: string; children: ReactNode; edit?: () => void }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
      {edit && <dd><button type="button" className={styles.link} aria-label={"Edit " + label} onClick={edit}>Edit</button></dd>}
    </div>
  );
}

export default function BookingPreview(props: Props) {
  const { selection, services, artists } = props;
  const [draft, setDraft] = useState(() => receive(empty, props));
  const [now, setNow] = useState(() => new Date());
  const panel = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const focusOnStep = useRef(false);

  if (selection !== draft.source) setDraft(receive(draft, props));

  const service = services.find(s => s.id === draft.serviceId);
  const eligible = artists.filter(a => !service || service.staffIds.includes(a.id));
  const artist = eligible.find(a => a.id === draft.artistId);
  const artistId = artist?.id;
  const needsCalendar = draft.step >= 3;
  const days = !needsCalendar || !service ? [] : demoDays({
    hours: site.hours, timeZone: site.timeZone, artists, service, artistId,
  }, now);
  const validTime = isAvailable(days, draft.date, draft.time);
  const step = !service ? 1 : draft.artistId && !artist ? 2 : draft.step > 3 && !validTime ? 3 : draft.step;
  const availableServices = services.filter(s => !artist || s.staffIds.includes(artist.id));

  useEffect(() => {
    if (!needsCalendar) return;
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 15_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [needsCalendar]);

  useEffect(() => {
    if (!focusOnStep.current) return;
    focusOnStep.current = false;
    title.current?.focus({ preventScroll: true });
    const top = panel.current?.getBoundingClientRect().top;
    if (top !== undefined && (top < 90 || top > window.innerHeight * 0.5)) {
      panel.current?.scrollIntoView({ block: "start" });
    }
  }, [step]);

  function go(next: number) {
    focusOnStep.current = true;
    setNow(new Date());
    setDraft({ ...draft, artistId: artistId ?? "", step: next });
  }
  function update(fields: Partial<Draft>) {
    setDraft({ ...draft, ...fields, step });
  }

  return (
    <div className={styles.panel} ref={panel} role="region" aria-label={preview.label}>
      <p className={styles.label}>{preview.label}</p>
      <div className={styles.progress}>
        <span>Step {step} of 5</span>
        {preview.steps.map((name, i) => <i aria-hidden="true" key={name} className={i < step ? styles.done : undefined} />)}
      </div>
      <h3 tabIndex={-1} ref={title} aria-live="polite">{preview.steps[step - 1]}</h3>
      {step === 1 && (
        <>
          {artist && (
            <div className={styles.preset}>
              <span>Artist · {artist.name}</span>
              <button type="button" className={styles.link} onClick={() => update({ artistId: "" })}>Clear artist</button>
            </div>
          )}
          {!site.verified.services && <p className={styles.meta}>{site.menu.notice}</p>}
          <div role="radiogroup" aria-label="Service">
            {availableServices.map(s => (
              <label key={s.id} className={styles.choice}>
                <input type="radio" name="sample-service" value={s.id}
                  checked={s.id === service?.id} onChange={() => update({ serviceId: s.id })} />
                <span>{s.name}</span>
                <span>{money.format(s.price)}</span>
                <span>{s.minutes} min</span>
              </label>
            ))}
          </div>
        </>
      )}
      {step === 2 && service && (
        <>
          <p className={styles.meta}>{service.name} · {service.minutes} min · {money.format(service.price)}</p>
          <div role="radiogroup" aria-label="Nail artist">
            <label className={styles.choice}>
              <input type="radio" name="sample-artist" checked={!artistId} value=""
                onChange={() => update({ artistId: "" })} />
              <span>{preview.anyArtist}</span>
            </label>
            {eligible.map(a => (
              <label key={a.id} className={styles.choice}>
                <input type="radio" name="sample-artist" value={a.id} checked={a.id === artistId}
                  onChange={() => update({ artistId: a.id })} />
                <span>{a.name}<small>{a.specialty}</small></span>
              </label>
            ))}
          </div>
          {!eligible.length && <p role="status">No sample artists for this service. Choose another service.</p>}
        </>
      )}
      {step === 3 && service && (
        <>
          <p className={styles.meta}>{service.name} · {service.minutes} min · {artist?.name ?? preview.anyArtist}</p>
          {draft.time !== null && !validTime && <p role="status">That time is no longer available. Choose a new time.</p>}
          <Calendar days={days} date={draft.date} time={draft.time} onChange={(date, time) => update({ date, time })} />
        </>
      )}
      {step === 4 && (
        <form id="sample-details" autoComplete="off" onSubmit={event => { event.preventDefault(); go(5); }}>
          <p className={styles.meta}>Use sample details only. Nothing is sent or saved.</p>
          <div className={styles.fields}>
            <label>Name
              <input required maxLength={80} pattern=".*\S.*" value={draft.name}
                onChange={e => update({ name: e.target.value })} placeholder="Taylor Lee" />
            </label>
            <label>Phone
              <input type="tel" required maxLength={32} pattern="\+?(?:[ \(\)\.\-]*\d){7,15}[ \(\)\.\-]*"
                title="Use 7 to 15 digits, with optional spaces, dashes or parentheses."
                value={draft.phone} onChange={e => update({ phone: e.target.value })} placeholder="(202) 555-0141" />
            </label>
            <label>Email (optional)
              <input type="email" maxLength={254} value={draft.email} onChange={e => update({ email: e.target.value })} />
            </label>
            <label>Design notes (optional)
              <textarea rows={3} maxLength={500} value={draft.notes} onChange={e => update({ notes: e.target.value })} />
            </label>
          </div>
        </form>
      )}
      {step === 5 && service && draft.time !== null && (
        <>
          <dl className={styles.review}>
            <ReviewRow label="Service" edit={() => go(1)}>{service.name} · {service.minutes} min</ReviewRow>
            <ReviewRow label="Artist" edit={() => go(2)}>{artist?.name ?? preview.anyArtist}</ReviewRow>
            <ReviewRow label="Date and time" edit={() => go(3)}>
              {dayLabel(draft.date)} · {hourLabel(draft.time)} ET
            </ReviewRow>
            <ReviewRow label="Details" edit={() => go(4)}>
              {[draft.name, draft.phone, draft.email, draft.notes].filter(Boolean).join("\n")}
            </ReviewRow>
            <ReviewRow label="Sample total">{money.format(service.price)}</ReviewRow>
          </dl>
          <p className={styles.notice}>
            {preview.notice} <a href={site.booking.href}>{site.booking.label}</a>
          </p>
        </>
      )}
      {step < 5 && (
        <div className={styles.actions}>
          {step > 1 && (
            <button className={styles.back} type="button" onClick={() => go(step - 1)}>
              <ArrowLeft size={16} aria-hidden="true" /> Back
            </button>
          )}
          {step === 4 ? (
            <button key="review" className={styles.next} type="submit" form="sample-details">
              Review <ArrowRight size={17} aria-hidden="true" />
            </button>
          ) : (
            <button key="continue" className={styles.next} type="button" onClick={() => go(step + 1)}
              disabled={!service || (step === 2 && !eligible.length) || (step === 3 && !validTime)}>
              Continue <ArrowRight size={17} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
