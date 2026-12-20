"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  CalendarDays, Check, ChevronLeft, ChevronRight, CircleCheck, Clock3, Globe2,
  Layers3, LoaderCircle, Paintbrush, Scissors, Sparkles, UserRound, X,
} from "lucide-react";
import type { Booking, Bootstrap, NewBooking, Service, Slot } from "@/lib/booking-types";
import { site } from "@/lib/site-data";
import { adminFetch } from "./AdminAccess";
import { BusinessBrand, useBusinessTitle } from "./BusinessBrand";
import RememberedAppointments from "./RememberedAppointments";
import { rememberAppointment } from "@/lib/remembered-appointments";
import "./book.css";

type AdminProps = {
  data: Bootstrap;
  date: string;
  staffId?: string;
  start?: number;
  onClose: () => void;
  onSaved: (booking: Booking) => void;
};

const weekdays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const steps = ["Services", "Date & time", "Details"];
const initialDetails = { clientName: "", email: "", phone: "", notes: "" };

function asDate(day: string) {
  return new Date(day + "T12:00:00Z");
}

function dateLabel(day: string, options: Intl.DateTimeFormatOptions) {
  return asDate(day).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}

function formattedTime(minutes: number) {
  const hour = Math.floor(minutes / 60);
  return (hour % 12 || 12) + ":" + String(minutes % 60).padStart(2, "0") + (hour >= 12 ? " PM" : " AM");
}

function money(value: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function shiftDay(value: string, days: number) {
  const day = asDate(value);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

function shiftMonth(value: string, months: number) {
  const day = asDate(value.slice(0, 7) + "-01");
  day.setUTCMonth(day.getUTCMonth() + months);
  return day.toISOString().slice(0, 10);
}

function initials(name: string) {
  const words = name.trim().split(/\s+/);
  return [words[0]?.[0], words.length > 1 ? words.at(-1)?.[0] : ""].join("").toUpperCase();
}

function ServiceIcon({ category }: { category: string }) {
  if (/nail|manicure|pedicure|beauty/i.test(category)) return <Sparkles size={20} />;
  if (/colou?r|paint/i.test(category)) return <Paintbrush size={20} />;
  if (/hair|cut|style/i.test(category)) return <Scissors size={20} />;
  return <Layers3 size={20} />;
}

async function request<T>(url: string, options?: RequestInit, admin = false): Promise<T> {
  const response = admin ? await adminFetch(url, options) :
    await fetch(url + (url.includes("?") ? "&" : "?") + "public=1", { ...options, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = body && typeof body === "object" && "error" in body && typeof body.error === "string" ? body.error : "We couldn’t complete that request. Please try again.";
    throw new RequestError(detail, response.status);
  }
  return body as T;
}

class RequestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

function MonthPicker({ value, today, max, onChange }: { value: string; today: string; max: string; onChange: (day: string) => void }) {
  const [month, setMonth] = useState(value.slice(0, 7) + "-01");
  const first = asDate(month);
  const next = shiftMonth(month, 1);
  const totalDays = asDate(shiftDay(next, -1)).getUTCDate();
  const prev = shiftMonth(month, -1);
  return <section className="bf-month" aria-label="Choose appointment date">
    <div className="bf-month-head">
      <span aria-live="polite">{dateLabel(month, { month: "long", year: "numeric" })}</span>
      <div className="bf-month-arrows">
        <button type="button" aria-label="Previous month" disabled={prev.slice(0, 7) < today.slice(0, 7)} onClick={() => setMonth(prev)}><ChevronLeft size={18} /></button>
        <button type="button" aria-label="Next month" disabled={next > max} onClick={() => setMonth(next)}><ChevronRight size={18} /></button>
      </div>
    </div>
    <div className="bf-month-grid">
      {weekdays.map(day => <span key={day} className="bf-weekday" aria-hidden="true">{day}</span>)}
      {Array.from({ length: first.getUTCDay() }, (_, i) => <span key={"blank-" + i} />)}
      {Array.from({ length: totalDays }, (_, i) => {
        const day = month.slice(0, 8) + String(i + 1).padStart(2, "0");
        return <button type="button" key={day} className={"bf-date" + (day === today ? " bf-today" : "")}
          disabled={day < today || day > max} aria-pressed={day === value}
          aria-label={dateLabel(day, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
          onClick={() => onChange(day)}>{i + 1}</button>;
      })}
    </div>
  </section>;
}

export function PublicBooking() {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [preferred] = useState<{staff?:string;service?:string;date?:string;time?:number;look?:string}>(() => {
    if (typeof window === "undefined") return {};
    const query = new URLSearchParams(window.location.search);
    const date = query.get("date") ?? "", time = Number(query.get("time"));
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(asDate(date).valueOf()) && shiftDay(date, 0) === date;
    return {
      staff: query.get("staff") || undefined, service: query.get("service") || undefined,
      look: query.get("look") || undefined,
      date: valid ? date : undefined,
      time: query.has("time") && Number.isInteger(time) && time >= 0 && time < 1440 ? time : undefined,
    };
  });
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useBusinessTitle("Booking preview", data?.settings.name);
  useEffect(() => {
    let active: AbortController | undefined;
    async function refresh() {
      if (document.visibilityState === "hidden") return;
      active?.abort();
      const controller = new AbortController();
      active = controller;
      try {
        const latest = await request<Bootstrap>("/api/bootstrap", { signal: controller.signal });
        if (!controller.signal.aborted) { setData(latest); setError(""); }
      } catch (err) { if (!controller.signal.aborted) setError(message(err)); }
    }
    void refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => { active?.abort(); document.removeEventListener("visibilitychange", refresh); };
  }, [attempt]);
  return <div className="bf-public bf">
    <header className="bf-public-head"><Link prefetch={false} href="/" target="_top" aria-label={site.name + " home"}><BusinessBrand name={data?.settings.name} logoUrl={data?.settings.logoUrl} fallback={site.name} /></Link><Link prefetch={false} href="/" target="_top" className="bf-back-home">Back to website</Link></header>
    <main className="bf-public-main">
      <RememberedAppointments place="booking" />
      {data ? <BookingFlow data={data} date={preferred.date && preferred.date <= shiftDay(data.today,365) ? preferred.date : data.today} staffId={preferred.staff} start={preferred.time} initialServiceId={preferred.service} initialLookId={preferred.look} /> :
        <div className="bf-load" role="status">{error ? <><p>{error}</p><button type="button" className="bf-secondary" onClick={() => { setError(""); setAttempt(value => value + 1); }}>Try again</button></> : <><LoaderCircle className="bf-spinner" size={22} /> Loading services…</>}</div>}
    </main>
  </div>;
}

export function AdminBookingDialog({ data, date, staffId, start, onClose, onSaved }: AdminProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const id = useId();
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = oldOverflow; node.close(); };
  }, []);
  return <dialog className="bf bf-dialog" ref={dialog} aria-labelledby={id}
    onCancel={event => { event.preventDefault(); if (!submitting) onClose(); }}
    onClick={event => { if (event.target === dialog.current && !submitting) {
      const rect = dialog.current.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
    } }}>
    <div className="bf-dialog-head"><span id={id}><span className="bf-head-icon"><CalendarDays size={17} /></span> New appointment</span>
      <button type="button" className="bf-close" disabled={submitting} onClick={onClose} aria-label="Close new appointment"><X size={19} /></button>
    </div>
    <BookingFlow data={data} date={date} staffId={staffId} start={start} onSaved={onSaved} onBusy={setSubmitting} />
  </dialog>;
}

type FlowProps = Pick<AdminProps, "data" | "date" | "staffId" | "start"> & {
  initialServiceId?: string;
  initialLookId?: string;
  onSaved?: AdminProps["onSaved"];
  onBusy?: (busy: boolean) => void;
};

function BookingFlow({ data: initialData, date, staffId, start, initialServiceId, initialLookId, onSaved, onBusy }: FlowProps) {
  const [refreshed, setRefreshed] = useState<{source: Bootstrap; update: Bootstrap} | null>(null);
  const data = refreshed?.source === initialData ? refreshed.update : initialData;
  const isAdmin = Boolean(onSaved);
  const titleId = useId();
  const firstHeading = useRef<HTMLHeadingElement>(null);
  const headingMounted = useRef(false);
  const initialService = initialData.services.find(item => item.id === initialServiceId && item.active && (!staffId || item.staffIds.includes(staffId)));
  const [step, setStep] = useState(initialService ? 1 : 0);
  const [serviceIds, setServiceIds] = useState<string[]>(initialService ? [initialService.id] : []);
  const [day, setDay] = useState(date < data.today ? data.today : date);
  const [choice, setChoice] = useState<Slot | null>(null);
  const suggestedLook = initialService?.id === site.portfolio.serviceId && initialLookId === site.portfolio.featured
    ? site.gallery.find(look => look.id === initialLookId)?.name : undefined;
  const [details, setDetails] = useState(() => ({ ...initialDetails, notes: suggestedLook ?? "" }));
  const [response, setResponse] = useState<Booking | null>(null);
  const [cancelLink, setCancelLink] = useState("");
  const [remembered, setRemembered] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsKey, setSlotsKey] = useState("");
  const [slotError, setSlotError] = useState("");
  const [trySlots, setTrySlots] = useState(0);
  const [expanded, setExpanded] = useState<string[]>([]);
  const preferred = useRef<Slot | null>(staffId && start != null && day === date ? { staffId, start } : null);
  const submitting = useRef(false);
  const pendingRequest = useRef<{ body: string; key: string } | null>(null);
  const services = useMemo(() => data.services.filter(item => item.active && data.staff.some(person => person.active && item.staffIds.includes(person.id)) && (!staffId || item.staffIds.includes(staffId))), [data, staffId]);
  const selectedServices = serviceIds.map(id => services.find(item => item.id === id)).filter((item): item is Service => Boolean(item));
  const totalDuration = selectedServices.reduce((total, item) => total + item.duration, 0);
  const totalPrice = Math.round(selectedServices.reduce((total, item) => total + item.price, 0) * 100) / 100;
  const person = data.staff.find(item => item.id === choice?.staffId);
  const eligible = data.staff.filter(item => item.active && selectedServices.every(service => service.staffIds.includes(item.id)) && (!staffId || item.id === staffId));
  const groups = [...new Set(services.map(item => item.category))];
  const key = day + "_" + serviceIds.join(",");
  const maxDay = shiftDay(data.today, 365);
  const price = (value: number) => money(value, data.settings.currency);

  useEffect(() => {
    if (headingMounted.current) firstHeading.current?.focus();
    else headingMounted.current = true;
  }, [step, response]);

  useEffect(() => {
    if (step !== 1 || !serviceIds.length) return;
    const controller = new AbortController();
    request<{ slots: Slot[] }>("/api/slots?" + new URLSearchParams({ date: day, serviceIds: serviceIds.join(",") }), { signal: controller.signal }, isAdmin)
      .then(result => {
        if (controller.signal.aborted) return;
        setSlots(result.slots); setSlotsKey(key);
        const desired = preferred.current;
        preferred.current = null;
        setChoice(old => {
          const target = old || desired;
          return target && result.slots.some(slot => slot.start === target.start && slot.staffId === target.staffId) ? target : null;
        });
        if (desired) {
          if (result.slots.some(slot => slot.staffId === desired.staffId && slot.start === desired.start)) setExpanded([desired.staffId]);
          else setSaveError("The calendar time you selected is unavailable for these services. Choose another time below.");
        }
      }).catch(err => { if (!controller.signal.aborted) { setSlotError(message(err)); setSlots([]); setChoice(null); } });
    return () => controller.abort();
  }, [step, key, day, trySlots, isAdmin, serviceIds]);

  function refreshSlots() {
    setSlotError(""); setSlotsKey(""); setExpanded([]);
    setTrySlots(n => n + 1);
  }

  function chooseService(item: Service) {
    if (!serviceIds.includes(item.id) && serviceIds.length >= 8) { setSaveError("Choose up to eight services per visit."); return; }
    if (item.id === initialServiceId && serviceIds.includes(item.id) && suggestedLook && details.notes === suggestedLook) {
      setDetails({ ...details, notes: "" });
    }
    setServiceIds(ids => ids.includes(item.id) ? ids.filter(id => id !== item.id) : [...ids, item.id]);
    setChoice(null); setSaveError("");
  }

  function selectDay(newDay: string) {
    if (day === newDay) return;
    preferred.current = null;
    refreshSlots(); setChoice(null); setSaveError(""); setDay(newDay);
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    if (!choice || selectedServices.length !== serviceIds.length || !eligible.some(member => member.id === choice.staffId)) {
      setSaveError("Service availability changed. Please review your selections.");
      setChoice(null); setServiceIds([]); setStep(0);
      return;
    }
    if (!details.clientName.trim()) { setSaveError("Enter the client’s name to continue."); return; }
    const phone = details.phone.trim();
    const digits = phone.replace(/\D/g, "");
    if (!/^\+?[0-9 ().-]+$/.test(phone) || digits.length < 7 || digits.length > 15) {
      setSaveError("Enter a phone number with 7–15 digits. Include the country code for international numbers.");
      return;
    }
    const email = details.email.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setSaveError("Enter a valid email address or leave it blank.");
      return;
    }
    submitting.current = true; setSaving(true); onBusy?.(true); setSaveError("");
    const booking: NewBooking = {
      ...details, clientName: details.clientName.trim(), email, phone, notes: details.notes.trim(),
      staffId: choice.staffId, serviceId: serviceIds[0], serviceIds, date: day, start: choice.start,
      expectedPrice: totalPrice, expectedDuration: totalDuration, expectedCurrency: data.settings.currency,
    };
    const body = JSON.stringify(booking);
    if (pendingRequest.current?.body !== body) pendingRequest.current = { body, key: crypto.randomUUID() };
    try {
      const result = await request<{ booking: Booking; cancelToken?: string }>("/api/bookings", {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": pendingRequest.current.key }, body,
      }, isAdmin);
      setResponse(result.booking);
      setCancelLink(result.cancelToken ? `${window.location.origin}/cancel#token=${result.cancelToken}` : "");
      if (result.cancelToken) setRemembered(rememberAppointment(result.cancelToken));
      onSaved?.(result.booking);
    } catch (err) {
      setSaveError(message(err));
      if (err instanceof RequestError && (err.status === 409 || err.status === 404)) {
        setChoice(null);
        preferred.current = null;
        try {
          const updated = await request<Bootstrap>("/api/bootstrap", undefined, isAdmin);
          setRefreshed({source: initialData, update: updated});
          const current = serviceIds.map(id => updated.services.find(item => item.active && item.id === id));
          const termsChanged = current.some((item,index) => !item || item.price !== selectedServices[index].price || item.duration !== selectedServices[index].duration) || updated.settings.currency !== data.settings.currency;
          if (termsChanged || !updated.staff.some(member => member.active && current.every(item => item?.staffIds.includes(member.id)))) {
            setServiceIds([]); setStep(0);
          } else {
            setDay(value => value < updated.today ? updated.today : value);
            refreshSlots(); setStep(1);
          }
        } catch {
          setServiceIds([]); setStep(0);
          setSaveError("The studio’s availability changed. Reload this page to review current services and times.");
        }
      }
    } finally {
      submitting.current = false; setSaving(false); onBusy?.(false);
    }
  }

  function startAgain() {
    pendingRequest.current = null;
    setResponse(null); setCancelLink(""); setRemembered(false); setLinkCopied(false); setStep(0); setServiceIds([]); setDay(data.today); setChoice(null); setDetails(initialDetails); setSaveError("");
  }

  if (response) return <div className="bf-success">
    <span className="bf-success-icon"><CircleCheck size={33} strokeWidth={1.65} /></span>
    <h1 ref={firstHeading} tabIndex={-1}>{data.preview ? "Test booking saved" : "Appointment confirmed"}</h1>
    <p>{data.preview ? `${response.clientName}, this test booking only appears in the preview. No salon appointment, payment or notification was made.` : `${response.clientName}, your appointment at ${data.settings.name} is booked.`}</p>
    <div className="bf-success-card"><strong>{response.serviceName}</strong>
      <span><CalendarDays size={17} />{dateLabel(response.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</span>
      <span><Clock3 size={17} />{formattedTime(response.start)} – {formattedTime(response.end)}</span>
      <span><UserRound size={17} />{response.staffName}</span>
      <span><Globe2 size={17} />{data.settings.timezone.replaceAll("_", " ")}</span>
      <div><span>Total</span><b>{money(response.price, response.currency ?? data.settings.currency)}</b></div>
    </div>
    {!isAdmin && cancelLink && <div className="bf-cancel-link">
      <p>{remembered ? "This browser will show your appointment when you return. Save this private link to use on another device." : "Save this private link to return to your appointment."} Anyone with the link can cancel it.</p>
      <a href={cancelLink}>Review or cancel appointment</a>
      <button type="button" className="bf-secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(cancelLink); setLinkCopied(true); } catch { setLinkCopied(false); }
      }}>{linkCopied ? "Link copied" : "Copy cancellation link"}</button>
      <input readOnly value={cancelLink} aria-label="Cancellation link" onFocus={event => event.target.select()} />
    </div>}
    <button type="button" className="bf-secondary" onClick={startAgain}>Book another appointment</button>
  </div>;

  const title = step === 0 ? "Choose your services" : step === 1 ? "Choose a date and time" : (isAdmin ? "Client details" : "Your details");
  const requestedPerson = data.staff.find(item => item.id === staffId);
  const selectedStaffServices = staffId && services.some(item => item.staffIds.includes(staffId));
  return <div className={"bf-flow" + (isAdmin ? " bf-admin-flow" : "")}>
    {!isAdmin && <div className="bf-intro"><h1>{requestedPerson ? "Book with " + requestedPerson.name : "Book an appointment"}</h1><p>Choose one or more services and explore sample times with {data.settings.name}. This is a test booking preview.</p></div>}
    <div className={"bf-body bf-step-" + step}>
      <div className="bf-content">
        <nav className="bf-steps" aria-label="Booking progress">{steps.map((label, index) => <div key={label}>
          <button type="button" disabled={index >= step || saving} aria-current={index === step ? "step" : undefined}
            data-complete={index < step} onClick={() => { if (index === 1) refreshSlots(); setStep(index); setSaveError(""); }}>
            <span>{index < step ? <Check size={12} strokeWidth={3} /> : index + 1}</span>{label}
          </button>{index < steps.length - 1 && <i aria-hidden="true" />}
        </div>)}</nav>
        <section aria-labelledby={titleId} className="bf-stage">
          <h2 id={titleId} tabIndex={-1} ref={firstHeading}>{title}</h2>
          {saveError && <p className="bf-error" role="alert">{saveError}</p>}
          {step === 0 && <>
            <p className="bf-service-help">Select all the services you want in one visit. The calendar will reserve enough time for the full appointment.</p>
            {services.length === 0 ? <p className="bf-empty">There are no services available to book yet.</p> : groups.map(category => <section className="bf-group" key={category}>
              <h3>{category || "Services"}</h3>
              <div className="bf-service-list">{services.filter(item => item.category === category).sort((a, b) => selectedStaffServices ? Number(b.staffIds.includes(staffId!)) - Number(a.staffIds.includes(staffId!)) : 0).map(item =>
                <button className="bf-service" key={item.id} type="button" aria-pressed={serviceIds.includes(item.id)} onClick={() => chooseService(item)}>
                  <span className="bf-service-icon"><ServiceIcon category={category} /></span>
                  <span className="bf-service-name"><strong>{item.name}</strong><small>{item.duration} min</small></span>
                  <b>{price(item.price)}</b><span className="bf-service-check" aria-hidden="true">{serviceIds.includes(item.id) && <Check size={15} strokeWidth={3} />}</span>
                </button>)}</div>
            </section>)}
            {serviceIds.length > 0 && <div className="bf-service-continue">
              <p>{serviceIds.length} {serviceIds.length === 1 ? "service" : "services"} · {totalDuration} minutes · {price(totalPrice)}</p>
              {eligible.length === 0 && <p className="bf-error">No team member offers this combination. Choose a different set of services.</p>}
              {totalDuration > 720 && <p className="bf-error">For appointments over 12 hours, please contact the studio.</p>}
              <button type="button" className="bf-primary" disabled={eligible.length === 0 || totalDuration > 720} onClick={() => { refreshSlots(); setStep(1); setSaveError(""); }}>Choose date and time <ChevronRight size={17} /></button>
            </div>}
          </>}
          {step === 1 && selectedServices.length > 0 && <>
            <button type="button" className="bf-add-services" onClick={() => { setStep(0); setChoice(null); }}>Edit services</button>
            <MonthPicker key={day.slice(0,7)} value={day} today={data.today} max={maxDay} onChange={selectDay} />
            <section className="bf-time-section" aria-labelledby={titleId + "-times"}>
              <div className="bf-time-title"><h3 id={titleId + "-times"}>Available times</h3><span>{dateLabel(day, { weekday: "short", month: "short", day: "numeric" })}</span></div>
              <p className="bf-zone"><Globe2 size={14} />{data.settings.timezone.replaceAll("_", " ")}</p>
              {slotError ? <div className="bf-error" role="alert">{slotError} <button type="button" onClick={refreshSlots}>Retry</button></div> : slotsKey !== key ? <p className="bf-load" role="status"><LoaderCircle size={16} className="bf-spinner" /> Checking availability…</p> :
                <div className="bf-staff-list">{eligible.map(member => {
                  const available = slots.filter(slot => slot.staffId === member.id).sort((a, b) => a.start - b.start);
                  const open = expanded.includes(member.id);
                  const concise = available.slice(0, 4);
                  if (choice?.staffId === member.id && !concise.some(slot => slot.start === choice.start) && concise.length === 4) concise[3] = choice;
                  return <div className="bf-person" key={member.id}>
                    <div className="bf-person-id"><span className={"bf-avatar bf-" + member.color}>{initials(member.name)}</span>
                      <div><strong>{member.name}</strong>{member.role && <small>{member.role}</small>}</div>
                    </div>
                    {available.length > 0 ? <div className="bf-slot-list">
                      {(open ? available : concise).map(slot => <button type="button" key={slot.start} className="bf-slot"
                        aria-label={formattedTime(slot.start) + " with " + member.name}
                        aria-pressed={choice?.staffId === member.id && choice.start === slot.start}
                        onClick={() => { setChoice(slot); setSaveError(""); }}>{formattedTime(slot.start)}</button>)}
                      {available.length > 4 && <button type="button" className="bf-more" aria-expanded={open}
                        onClick={() => setExpanded(old => open ? old.filter(id => id !== member.id) : [...old, member.id])}>{open ? "Fewer times" : "+" + (available.length - 4) + " more"}</button>}
                    </div> : <p className="bf-no-time">No times available</p>}
                  </div>;
                })}</div>}
              {slotsKey === key && !slots.length && day < maxDay && <button type="button" className="bf-secondary bf-next-day" onClick={() => selectDay(shiftDay(day, 1))}>Check the next day</button>}
            </section>
            <div className="bf-actions"><button type="button" className="bf-secondary" onClick={() => { setStep(0); setSaveError(""); }}>Back</button>
              <button type="button" className="bf-primary" disabled={!choice || slotsKey !== key || Boolean(slotError)} onClick={() => { setStep(2); setSaveError(""); }}>Continue</button></div>
          </>}
          {step === 2 && <form className="bf-form" method="post" action="/api/bookings" onSubmit={confirm}>
            <label>Full name<input required autoComplete="name" name="name" maxLength={100} value={details.clientName}
              onChange={event => setDetails({ ...details, clientName: event.target.value })} /></label>
            <label>Phone number<input required type="tel" inputMode="tel" autoComplete="tel" name="phone" maxLength={40} value={details.phone}
              onChange={event => setDetails({ ...details, phone: event.target.value })} /></label>
            <label><span>Email address <small>(optional)</small></span><input type="email" autoComplete="email" name="email" maxLength={254} value={details.email}
              onChange={event => setDetails({ ...details, email: event.target.value })} /></label>
            <label><span>Appointment notes <small>(optional)</small></span><textarea name="notes" rows={3} maxLength={800} value={details.notes}
              onChange={event => setDetails({ ...details, notes: event.target.value })} /></label>
            <div className="bf-actions"><button type="button" className="bf-secondary" disabled={saving} onClick={() => { refreshSlots(); setStep(1); setSaveError(""); }}>Back</button>
              <button type="submit" className="bf-primary" disabled={saving}>{saving && <LoaderCircle size={16} className="bf-spinner" />}{saving ? "Saving…" : data.preview ? "Save test booking" : "Confirm appointment"}</button></div>
          </form>}
        </section>
      </div>
      <aside className="bf-summary" aria-label="Appointment summary">
        <div className="bf-summary-top"><span className="bf-summary-icon"><CalendarDays size={23} /></span><h2>Appointment summary</h2><p>{data.settings.name}</p></div>
        {selectedServices.length > 0 ? <div className="bf-summary-lines">
          {selectedServices.map(item => <strong key={item.id}>{item.name}</strong>)}<span><Clock3 size={16} />{totalDuration} minutes</span>
          {step > 0 && <span><CalendarDays size={16} />{dateLabel(day, { weekday: "short", month: "long", day: "numeric" })}{choice ? " · " + formattedTime(choice.start) : ""}</span>}
          {person && <span><UserRound size={16} />{person.name}</span>}
          <div className="bf-total"><span>Total</span><b>{price(totalPrice)}</b></div>
        </div> : requestedPerson ? <div className="bf-summary-lines">
          <strong>Your selected team member</strong>
          {start != null && date >= data.today && <span><CalendarDays size={16} />{dateLabel(date, { weekday: "short", month: "short", day: "numeric" })} · {formattedTime(start)}</span>}
          <span><UserRound size={16} />{requestedPerson.name}</span>
        </div> : <div className="bf-summary-placeholder">Your service, time, and price will appear here.</div>}
      </aside>
    </div>
  </div>;
}
