"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Funnel, Plus, UsersRound } from "lucide-react";
import type { Booking, Bootstrap, Service, Staff } from "@/lib/booking-types";
import "./calendar.css";

export type CalendarData = Bootstrap & { bookings: Booking[] };
export type CalendarSeed = { date: string; staffId?: string; start?: number };
type Props = {
  data: CalendarData;
  date: string;
  setDate: (date: string) => void;
  onCreate: (seed: CalendarSeed) => void;
  onOpen: (booking: Booking) => void;
};

function fromIso(date: string) { return new Date(`${date}T12:00:00Z`); }
function isoDate(date: Date) { return date.toISOString().slice(0, 10); }
function shiftDate(date: string, days: number) {
  const result = fromIso(date);
  result.setUTCDate(result.getUTCDate() + days);
  return isoDate(result);
}
function displayDate(date: string, options: Intl.DateTimeFormatOptions) {
  return fromIso(date).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}
function weekDates(date: string) {
  const firstDay = shiftDate(date, -fromIso(date).getUTCDay());
  return Array.from({ length: 7 }, (_, offset) => shiftDate(firstDay, offset));
}
function hoursFor(staff: Staff, date: string) {
  return Object.prototype.hasOwnProperty.call(staff.overrides, date)
    ? staff.overrides[date]
    : staff.weekly[fromIso(date).getUTCDay()];
}
function formatTime(minutes: number, compact = false) {
  const hour = Math.floor(minutes / 60);
  const min = minutes % 60;
  const clock = `${hour % 12 || 12}${compact && min === 0 ? "" : `:${String(min).padStart(2,"0")}`}`;
  return `${clock} ${hour % 24 < 12 ? "AM" : "PM"}`;
}
function shortRange(start: number, end: number) {
  const a = formatTime(start), b = formatTime(end);
  return `${a.slice(-2) === b.slice(-2) ? a.slice(0,-3) : a} – ${b}`;
}
function initials(name: string) {
  return name.trim().split(/\s+/).filter((_, i, parts) => i === 0 || i === parts.length - 1).map(word => word[0]).join("").toUpperCase();
}
function currentTime(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {timeZone: timezone, hourCycle: "h23", hour: "2-digit", minute: "2-digit", year: "numeric", month: "2-digit", day: "2-digit"}).formatToParts(new Date());
  const get = (key: string) => parts.find(part => part.type === key)?.value || "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minute: Number(get("hour")) * 60 + Number(get("minute")) };
}

function MonthPicker({ date, today, onSelect }: { date: string; today: string; onSelect: (date: string) => void }) {
  const [month, setMonth] = useState(date.slice(0, 7) + "-01");
  const offset = fromIso(month).getUTCDay();
  const last = fromIso(month);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const length = Math.ceil((offset + last.getUTCDate()) / 7) * 7;
  const days = Array.from({ length }, (_, index) => shiftDate(month, index - offset));
  function moveMonth(direction: number) {
    const next = fromIso(month);
    next.setUTCMonth(next.getUTCMonth() + direction, 1);
    setMonth(isoDate(next));
  }
  return <div className="cw-popover cw-month" role="dialog" aria-label="Select calendar date">
    <div className="cw-month-tools">
      <strong>{displayDate(month, { month: "long", year: "numeric" })}</strong>
      <button aria-label="Previous month" type="button" onClick={() => moveMonth(-1)}><ChevronLeft size={16} /></button>
      <button aria-label="Next month" type="button" onClick={() => moveMonth(1)}><ChevronRight size={16} /></button>
    </div>
    <div className="cw-month-grid">
      {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(day => <span className="cw-wday" key={day}>{day}</span>)}
      {days.map(day => <button key={day} type="button" onClick={() => onSelect(day)} className={[day === date ? "cw-picked" : "", day === today ? "cw-is-today" : "", day.slice(0,7) !== month.slice(0,7) ? "cw-outside" : ""].join(" ")} aria-label={displayDate(day, { dateStyle: "full" })} aria-pressed={day === date}>{Number(day.slice(-2))}</button>)}
    </div>
  </div>;
}

function DaySchedule({ date, staff, bookings, services, now, onOpen, onCreate }: {
  date: string; staff: Staff[]; bookings: Booking[]; services: Service[]; now: ReturnType<typeof currentTime> | null;
  onOpen: Props["onOpen"]; onCreate: Props["onCreate"];
}) {
  const members = new Set(staff.map(person => person.id));
  const records = bookings.filter(booking => booking.date === date && booking.status !== "cancelled" && members.has(booking.staffId));
  const workHours = staff.map(member => hoursFor(member, date)).filter(hours => hours != null);
  const starts = [...workHours.map(hours => hours.start), ...records.map(booking => booking.start)];
  const ends = [...workHours.map(hours => hours.end), ...records.map(booking => booking.end)];
  const start = starts.length ? Math.floor(Math.min(...starts) / 60) * 60 : 540;
  const end = Math.max(start + 60, ends.length ? Math.ceil(Math.max(...ends) / 60) * 60 : 1020);
  const hours = Array.from({ length: (end - start) / 60 }, (_, index) => start + index * 60);
  const pct = (minutes: number) => `${100 * minutes / (end - start)}%`;
  const slots = Array.from({length:(end - start) / 15},(_,index) => start + index*15);
  const dynamicStyle = { "--cw-count": staff.length, "--cw-hours": hours.length } as CSSProperties;
  const nowPosition = now && date === now.date && now.minute >= start && now.minute < end ? pct(now.minute - start) : null;
  return <div className="cw-grid-scroll" tabIndex={0} aria-label="Team schedule. Scroll horizontally for more staff when needed.">
    <div className="cw-day-sheet" style={dynamicStyle}>
      <div className="cw-team-head">
        <div className="cw-gutter-head" aria-hidden="true" />
        {staff.map(member => <div className="cw-member" key={member.id} data-color={member.color}>
          <span className="cw-avatar" aria-hidden="true">{initials(member.name)}</span>
          <span className="cw-member-text"><strong>{member.name}</strong><small>{member.role || "Team member"}</small></span>
        </div>)}
      </div>
      <div className="cw-time-grid">
        <div className="cw-ruler" aria-hidden="true">
          {hours.map(hour => <span key={hour} className="cw-hour-label" style={{ top: pct(hour - start) }}>{formatTime(hour)}</span>)}
        </div>
        {staff.map(member => {
          const opening = member.active ? hoursFor(member, date) : null;
          const events = records.filter(record => record.staffId === member.id).sort((a,b) => a.start - b.start);
          const lengths = services.filter(service => service.active && service.staffIds.includes(member.id)).map(service => service.duration);
          const shortest = lengths.length ? Math.min(...lengths) : Infinity;
          const withinHorizon = now && date >= now.date && date <= shiftDate(now.date, 365);
          const availableSlots = !opening || !withinHorizon ? [] : slots.filter(slot => (
            slot >= opening.start && slot + shortest <= opening.end && (date > now.date || slot > now.minute)
            && !events.some(event => event.start < slot + shortest && event.end > slot)
          ));
          return <div key={member.id} className="cw-lane" data-color={member.color} aria-label={`${member.name} schedule`}>
            {opening ? <>
              {opening.start > start && <div className="cw-closed" style={{top: 0, height: pct(opening.start - start)}} aria-label="Outside working hours" />}
              {opening.end < end && <div className="cw-closed" style={{top: pct(opening.end - start), bottom: 0}} aria-label="Outside working hours" />}
            </> : <div className="cw-closed cw-off-day"><span>Off duty</span></div>}
            {availableSlots.map((slot, index) =>
              <button type="button" key={slot} tabIndex={index === 0 ? 0 : -1} onKeyDown={event => {
                if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
                event.preventDefault();
                const offset = event.key === "ArrowDown" ? 1 : -1;
                event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(".cw-empty-slot")[index + offset]?.focus();
              }} className="cw-empty-slot" style={{top:pct(slot-start),height:pct(15)}} aria-label={`New appointment with ${member.name} at ${formatTime(slot)}`} onClick={() => onCreate({ date, staffId: member.id, start: slot })}><Plus size={14} /></button>
            )}
            {events.map(booking => {
              const duration = booking.end - booking.start;
              const time = shortRange(booking.start, booking.end);
              return <button type="button" className={`cw-booking ${duration < 30 ? "cw-tiny" : duration < 40 ? "cw-short" : duration < 55 ? "cw-mid" : ""}`} key={booking.id}
                style={{top:`calc(${pct(booking.start - start)} + 3px)`,height:`calc(${pct(Math.max(duration,15))} - ${duration < 30 ? 3 : 5}px)`}}
                onClick={() => onOpen(booking)} aria-label={`${booking.clientName}, ${booking.serviceName}, ${time}, ${member.name}, ${booking.status}`} title={`${booking.clientName} · ${booking.serviceName} · ${time}`}>
                <span className="cw-booking-time">{time}</span>
                <strong className="cw-booking-name">{booking.clientName}</strong>
                <span className="cw-booking-service">{booking.serviceName}</span>
              </button>;
            })}
          </div>;
        })}
        {nowPosition && <div className="cw-now" style={{ top: nowPosition }} aria-hidden="true"><span /></div>}
      </div>
      <div className="cw-last-line"><span>{formatTime(end)}</span></div>
    </div>
  </div>;
}

function WeekSchedule({ date, staff, bookings, today, onOpen, onDay }: {
  date: string; staff: Staff[]; bookings: Booking[]; today: string; onOpen: Props["onOpen"]; onDay: (date: string) => void;
}) {
  const dates = weekDates(date);
  const visible = new Map(staff.map(member => [member.id, member]));
  return <div className="cw-grid-scroll" tabIndex={0} aria-label="Weekly schedule. Scroll horizontally on small screens."><div className="cw-week-grid">
    {dates.map(day => {
      const records = bookings.filter(booking => booking.date === day && booking.status !== "cancelled" && visible.has(booking.staffId)).sort((a,b) => a.start - b.start || a.staffName.localeCompare(b.staffName));
      return <div key={day} className="cw-week-column">
        <button type="button" className={`cw-week-heading ${day === today ? "cw-week-today" : ""}`} onClick={() => onDay(day)} aria-label={`View ${displayDate(day, { dateStyle: "full" })}`}>
          <span>{displayDate(day, { weekday: "short" })}</span><strong>{Number(day.slice(-2))}</strong>
        </button>
        <div className="cw-week-cards">{records.length ? records.map(booking => <button type="button" key={booking.id} className="cw-week-booking" data-color={visible.get(booking.staffId)?.color} onClick={() => onOpen(booking)}>
          <span className="cw-booking-time">{formatTime(booking.start)}</span><strong className="cw-booking-name">{booking.clientName}</strong><span className="cw-booking-service">{visible.get(booking.staffId)?.name}</span>
        </button>) : <span className="cw-week-empty">{staff.some(member => member.active && hoursFor(member, day)) ? "No appointments" : "Closed"}</span>}</div>
      </div>;
    })}
  </div></div>;
}

export default function CalendarWorkspace({ data, date, setDate, onCreate, onOpen }: Props) {
  const [mode, setMode] = useState<"day" | "week">("day");
  const [popover, setPopover] = useState<"date" | "staff" | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [now, setNow] = useState<ReturnType<typeof currentTime> | null>(null);
  const dateRef = useRef<HTMLDivElement>(null);
  const staffRef = useRef<HTMLDivElement>(null);
  const today = now?.date || data.today;
  const dates = weekDates(date);
  const scopeStart = mode === "week" ? dates[0] : date;
  const scopeEnd = mode === "week" ? dates[6] : date;
  const bookedIds = new Set(data.bookings.filter(booking => booking.date >= scopeStart && booking.date <= scopeEnd && booking.status !== "cancelled").map(booking => booking.staffId));
  const staff = data.staff.filter(member => member.active || bookedIds.has(member.id));
  const visible = staff.filter(member => !hidden.has(member.id));
  useEffect(() => {
    const update = () => setNow(currentTime(data.settings.timezone));
    update();
    const timer = window.setInterval(update, 30_000);
    return () => window.clearInterval(timer);
  }, [data.settings.timezone]);
  useEffect(() => {
    if (!popover) return;
    const trigger = popover === "date" ? dateRef : staffRef;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !trigger.current?.contains(event.target)) setPopover(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setPopover(null);
        trigger.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [popover]);
  function go(day: string) { setDate(day); setPopover(null); }
  function toggleMember(id: string) {
    setHidden(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  const dayTitle = displayDate(date, {weekday:"long", month:"long", day:"numeric"});
  const weekTitle = `${displayDate(dates[0], { month: "short", day:"numeric" })} – ${displayDate(dates[6], { month: dates[0].slice(0,7) === dates[6].slice(0,7) ? undefined : "short", day:"numeric" })}`;
  return <section className="cw-panel" aria-label="Booking calendar">
    <div className="cw-toolbar">
      <div className="cw-date-nav">
        <div className="cw-prevnext"><button type="button" className="cw-tool-btn cw-square" aria-label={mode === "day" ? "Previous day" : "Previous week"} onClick={() => go(shiftDate(date, mode === "day" ? -1 : -7))}><ChevronLeft size={17}/></button>
        <button type="button" className="cw-tool-btn cw-square" aria-label={mode === "day" ? "Next day" : "Next week"} onClick={() => go(shiftDate(date, mode === "day" ? 1 : 7))}><ChevronRight size={17}/></button></div>
        <button type="button" className="cw-tool-btn cw-today" onClick={() => go(today)}>Today</button>
      </div>
      <div className="cw-date-picker" ref={dateRef}>
        <button type="button" className="cw-date-title" aria-label={`Choose date, ${mode === "day" ? dayTitle : weekTitle}`} aria-expanded={popover === "date"} aria-haspopup="dialog" onClick={() => setPopover(popover === "date" ? null : "date")}><span>{mode === "day" ? dayTitle : weekTitle}</span><ChevronDown size={14}/></button>
        {popover === "date" && <MonthPicker date={date} today={today} onSelect={go} />}
      </div>
      <div className="cw-display-tools">
        <div className="cw-mode" aria-label="Calendar view">{(["day","week"] as const).map(item => <button type="button" key={item} aria-pressed={mode === item} className={mode === item ? "cw-mode-on" : ""} onClick={() => { setMode(item); setPopover(null); }}>{item === "day" ? "Day" : "Week"}</button>)}</div>
        <div className="cw-filter" ref={staffRef}>
          <button type="button" className="cw-tool-btn cw-filter-trigger" aria-haspopup="dialog" aria-expanded={popover === "staff"} onClick={() => setPopover(popover === "staff" ? null : "staff")}><Funnel size={16} /><span>Staff{visible.length !== staff.length ? ` (${visible.length})` : ""}</span><ChevronDown size={14}/></button>
          {popover === "staff" && <div className="cw-popover cw-staff-pop" role="dialog" aria-label="Filter staff calendars">
            <div className="cw-pop-heading"><strong>Staff calendars</strong><button type="button" onClick={() => setHidden(new Set())}>Show all</button></div>
            {staff.map(member => <label key={member.id} data-color={member.color}><input type="checkbox" checked={!hidden.has(member.id)} onChange={() => toggleMember(member.id)}/><span className="cw-custom-check" aria-hidden="true">{!hidden.has(member.id) && <Check size={13} />}</span><span>{member.name}</span></label>)}
            {!staff.length && <p>Add a team member to see their calendar.</p>}
          </div>}
        </div>
      </div>
    </div>
    {visible.length ? mode === "day" ? <DaySchedule date={date} staff={visible} bookings={data.bookings} services={data.services} now={now} onOpen={onOpen} onCreate={onCreate}/> : <WeekSchedule date={date} staff={visible} bookings={data.bookings} today={today} onOpen={onOpen} onDay={day => { setMode("day"); go(day); }}/> : <div className="cw-empty"><UsersRound size={28}/><strong>{staff.length ? "No staff selected" : "Your team calendar is ready"}</strong>{staff.length ? <button type="button" className="cw-tool-btn" onClick={() => setHidden(new Set())}>Show all staff</button> : <p>Add staff in Team to start scheduling.</p>}</div>}
  </section>;
}
