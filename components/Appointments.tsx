"use client";

import { adminFetch } from "./AdminAccess";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Banknote, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Clock3, Download, Mail, MessageSquare, Phone, Search, UserRound, X } from "lucide-react";
import type { Booking, BookingStatus, Bootstrap } from "@/lib/booking-types";
import { appointmentCsv } from "@/lib/appointment-csv";
import "./appointments.css";

const statusLabels: Record<BookingStatus, string> = {
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
};

const dateObject = (iso: string) => new Date(iso + "T12:00:00Z");

function shiftDate(iso: string, days: number) {
  const day = dateObject(iso);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

function dateLabel(iso: string, options: Intl.DateTimeFormatOptions) {
  return dateObject(iso).toLocaleDateString("en-US", { timeZone: "UTC", ...options });
}

function timeLabel(value: number) {
  const hours = Math.floor(value / 60);
  return (hours % 12 || 12) + ":" + String(value % 60).padStart(2, "0") + (hours < 12 ? " AM" : " PM");
}

function money(amount: number, currency: string) {
  return Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: amount % 1 === 0 ? 0 : 2 }).format(amount);
}

function Status({ value }: { value: BookingStatus }) {
  return <span className="ap-status" data-status={value}>{statusLabels[value]}</span>;
}

type AppointmentsProps = {
  data: Bootstrap & { bookings: Booking[] };
  date: string;
  setDate: (date: string) => void;
  onOpen: (booking: Booking) => void;
};

function ExportAppointments({ start, end, timezone }: { start: string; end: string; timezone: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const values = new FormData(event.currentTarget);
    const from = String(values.get("from")), to = String(values.get("to"));
    if (!from || !to || to < from || to > shiftDate(from, 366)) {
      setMessage("Choose an end date within one year of the start date.");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage("");
    try {
      const result = await adminFetch("/api/bookings?" + new URLSearchParams({from, to}), {signal: controller.signal});
      if (!result.ok) throw new Error("The appointments could not be downloaded. Please try again.");
      const {bookings} = await result.json<{bookings: Booking[]}>();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(new Blob([appointmentCsv(bookings, timezone)], {type:"text/csv;charset=utf-8"}));
      const link = document.createElement("a");
      link.href = url;
      link.download = `appointments-${from}-to-${to}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(`Exported ${bookings.length} ${bookings.length === 1 ? "appointment" : "appointments"}.`);
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "Please try again.");
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <div className="ap-export">
    <button type="button" className="ap-button" aria-expanded={open} onClick={() => { setOpen(!open); setMessage(""); }}><Download size={15} />Export appointments</button>
    {open && <form className="ap-export-form" onSubmit={download}>
      <p>Download all appointments in this date range, including customer contact details.</p>
      <label>From<input name="from" type="date" required defaultValue={start}/></label>
      <label>Through<input name="to" type="date" required defaultValue={end}/></label>
      <button className="ap-button" type="submit" disabled={busy}>{busy ? "Preparing…" : "Download CSV"}</button>
      {message && <p role="status">{message}</p>}
    </form>}
  </div>;
}

export default function Appointments({ data, date, setDate, onOpen }: AppointmentsProps) {
  const [query, setQuery] = useState("");
  const [staff, setStaff] = useState("");
  const [status, setStatus] = useState("");
  const weekStart = shiftDate(date, -dateObject(date).getUTCDay());
  const weekEnd = shiftDate(weekStart, 6);
  const needle = query.trim().toLowerCase();
  const week = data.bookings.filter(booking => booking.date >= weekStart && booking.date <= weekEnd);
  const bookings = week.filter(booking =>
    (!staff || booking.staffId === staff) &&
    (!status || booking.status === status) &&
    (!needle || [booking.clientName, booking.serviceName, booking.staffName, booking.email, booking.phone]
      .some(value => value?.toLowerCase().includes(needle)))
  ).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start || a.clientName.localeCompare(b.clientName));
  const groups = new Map<string, Booking[]>();
  for (const booking of bookings) {
    const rows = groups.get(booking.date) ?? [];
    rows.push(booking);
    groups.set(booking.date, rows);
  }

  function clearFilters() {
    setQuery("");
    setStaff("");
    setStatus("");
  }

  return (
    <section className="ap-list" aria-label="Appointment list">
      <div className="ap-toolbar">
        <div className="ap-weeknav">
          <button type="button" className="ap-icon-button" aria-label="Previous week" onClick={() => setDate(shiftDate(date, -7))}><ChevronLeft size={17} /></button>
          <button type="button" className="ap-icon-button" aria-label="Next week" onClick={() => setDate(shiftDate(date, 7))}><ChevronRight size={17} /></button>
          <button type="button" className="ap-button" onClick={() => setDate(data.today)}>This week</button>
        </div>
        <h2>{dateLabel(weekStart, { month: "short", day: "numeric", ...(weekStart.slice(0, 4) !== weekEnd.slice(0, 4) ? { year: "numeric" as const } : {}) })} – {dateLabel(weekEnd, { month: "short", day: "numeric", year: "numeric" })}</h2>
        <ExportAppointments key={weekStart} start={weekStart} end={weekEnd} timezone={data.settings.timezone} />
      </div>
      <div className="ap-filters">
        <label className="ap-search"><Search size={16} aria-hidden="true" /><input type="search" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search appointments" placeholder="Search appointments" /></label>
        <label className="ap-select"><select aria-label="Filter by staff" value={staff} onChange={e => setStaff(e.target.value)}>
          <option value="">All staff</option>
          {data.staff.map(person => <option value={person.id} key={person.id}>{person.name}</option>)}
        </select><ChevronDown size={14} aria-hidden="true" /></label>
        <label className="ap-select"><select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select><ChevronDown size={14} aria-hidden="true" /></label>
      </div>
      {groups.size > 0 ? (
        <div className="ap-groups">
          {[...groups].map(([day, rows]) => (
            <section key={day} className="ap-day" aria-label={dateLabel(day, { dateStyle: "full" })}>
              <h3>{dateLabel(day, { weekday: "long", month: "short", day: "numeric" })}<span>{rows.length} {rows.length === 1 ? "appointment" : "appointments"}</span></h3>
              {rows.map(booking => (
                <button key={booking.id} type="button" className="ap-row" onClick={() => onOpen(booking)} aria-label={`View ${booking.clientName}, ${booking.serviceName}, ${timeLabel(booking.start)}`}>
                  <span className="ap-row-time"><strong>{timeLabel(booking.start)}</strong><small>{booking.end - booking.start} min</small></span>
                  <span className="ap-row-client"><strong>{booking.clientName}</strong><small>{booking.serviceName}</small><small className="ap-mobile-staff">{booking.staffName}</small></span>
                  <span className="ap-row-staff"><i data-color={data.staff.find(s => s.id === booking.staffId)?.color} aria-hidden="true" />{booking.staffName}</span>
                  <span className="ap-row-price">{money(booking.price, booking.currency ?? "USD")}</span>
                  <Status value={booking.status} />
                  <ChevronRight className="ap-row-open" size={16} aria-hidden="true" />
                </button>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <div className="ap-empty">
          <ClipboardList size={27} aria-hidden="true" />
          <h3>{week.length ? "No matching appointments" : "No appointments this week"}</h3>
          {week.length > 0 && <button type="button" className="ap-button" onClick={clearFilters}>Clear filters</button>}
        </div>
      )}
    </section>
  );
}

type AppointmentDetailsProps = {
  booking: Booking;
  data: Bootstrap;
  onClose: () => void;
  onSaved: () => void;
};

export function AppointmentDetails({ booking: initialBooking, data, onClose, onSaved }: AppointmentDetailsProps) {
  const [booking, setBooking] = useState(initialBooking);
  const dialog = useRef<HTMLDialogElement>(null);
  const firstAction = useRef<HTMLButtonElement>(null);
  const [intent, setIntent] = useState<"cancelled" | "completed" | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const entry = dialog.current;
    const previousFocus = document.activeElement;
    entry?.showModal();
    return () => {
      entry?.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    if (intent) firstAction.current?.focus();
  }, [intent]);

  async function saveStatus() {
    if (!intent || pending) return;
    setPending(true);
    setError("");
    try {
      const response = await adminFetch("/api/bookings/" + encodeURIComponent(booking.id), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: intent, expectedStatus: booking.status }),
      });
      if (!response.ok) {
        const body: { error?: string } = await response.json<{ error?: string }>().catch(() => ({}));
        if (response.status === 409) {
          const current = await adminFetch(`/api/bookings?from=${booking.date}&to=${booking.date}`, { cache: "no-store" });
          if (current.ok) {
            const list = await current.json<{ bookings: Booking[] }>();
            const updated = list.bookings.find(item => item.id === booking.id);
            if (updated) setBooking(updated);
            setIntent(null);
          }
        }
        throw new Error(body.error || "The appointment could not be updated. Please try again.");
      }
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The appointment could not be updated.");
      setPending(false);
    }
  }

  function close() {
    if (!pending) onClose();
  }

  return (
    <dialog ref={dialog} className="ap-dialog" aria-labelledby="ap-detail-heading"
      onCancel={e => { e.preventDefault(); close(); }}
      onClick={e => { if (e.target === dialog.current) close(); }}>
      <div className="ap-dialog-content">
        <header className="ap-dialog-top">
          <span>Appointment details</span>
          <button type="button" className="ap-icon-button" aria-label="Close appointment details" onClick={close} disabled={pending}><X size={18} /></button>
        </header>
        <div className="ap-dialog-inner">
          <div className="ap-dialog-title"><h2 id="ap-detail-heading">{booking.clientName}</h2><Status value={booking.status} /></div>
          <p className="ap-detail-service">{booking.serviceName}</p>
          <dl className="ap-info-grid">
            <div><dt><CalendarDays size={16} />Date</dt><dd>{dateLabel(booking.date, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</dd></div>
            <div><dt><Clock3 size={16} />Time</dt><dd>{timeLabel(booking.start)} – {timeLabel(booking.end)}<small>{data.settings.timezone.replaceAll("_", " ")}</small></dd></div>
            <div><dt><UserRound size={16} />Staff</dt><dd>{booking.staffName}</dd></div>
            <div><dt><Banknote size={16} />Price</dt><dd>{money(booking.price, booking.currency ?? "USD")}</dd></div>
          </dl>
          <div className="ap-contact">
            <h3>Contact details</h3>
            {booking.phone && <a href={"tel:" + booking.phone.replace(/[^+\d]/g, "")}><Phone size={16} aria-hidden="true" />{booking.phone}</a>}
            {booking.email && <a href={"mailto:" + booking.email}><Mail size={16} aria-hidden="true" />{booking.email}</a>}
            {!booking.phone && !booking.email && <p>No contact details on file.</p>}
          </div>
          {booking.notes && <div className="ap-notes"><h3><MessageSquare size={16} />Appointment notes</h3><p>{booking.notes}</p></div>}
        </div>
        {error && <p role="alert" className="ap-error">{error}</p>}
        {booking.status === "confirmed" && (
          <footer className="ap-detail-actions">
            {intent && <div className="ap-confirm-copy" role="status"><strong>{intent === "cancelled" ? "Cancel this appointment?" : "Mark this appointment complete?"}</strong>
              <p>{intent === "cancelled" ? "This will release the reserved time for other bookings." : "This will record the service as completed."}</p>
            </div>}
            <div className="ap-actions-row">
              {intent ? <>
                <button type="button" ref={firstAction} className="ap-button" onClick={() => { setIntent(null); setError(""); }} disabled={pending}>Go back</button>
                <button type="button" className={intent === "cancelled" ? "ap-button ap-danger" : "ap-button ap-primary"} disabled={pending} onClick={() => void saveStatus()}>{pending ? "Saving…" : intent === "cancelled" ? "Confirm cancellation" : "Confirm completion"}</button>
              </> : <>
                <button type="button" className="ap-button ap-cancel" onClick={() => setIntent("cancelled")}>Cancel appointment</button>
                <button type="button" className="ap-button ap-primary" onClick={() => setIntent("completed")}><Check size={16} />Mark complete</button>
              </>}
            </div>
          </footer>
        )}
      </div>
    </dialog>
  );
}
