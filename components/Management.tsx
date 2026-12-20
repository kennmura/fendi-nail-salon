"use client";

import { adminFetch } from "./AdminAccess";
import LogoSettings from "./LogoSettings";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type SelectHTMLAttributes } from "react";
import { CalendarDays, Check, ChevronDown, Pencil, Plus, Scissors, Store, Trash2, X } from "lucide-react";
import type { Bootstrap, Hours, Service, Settings, Staff, StaffColor, WeeklyHours } from "@/lib/booking-types";
import { DEFAULT_PUBLIC_BOOKING_LIMIT } from "@/lib/booking-types";
import "./management.css";

type Section = "team" | "services" | "availability" | "settings";
type StaffInput = Omit<Staff, "id">;
type ServiceInput = Omit<Service, "id">;
type ManagementProps = {
  section: Section;
  data: Bootstrap;
  onRefresh: () => void | Promise<void>;
  notify: (message: string) => void;
};
type Save = (action: () => Promise<void>, message: string) => Promise<boolean>;
type SaveControls = { busy: boolean; error: string; save: Save; reset: () => void };

const colors: Record<StaffColor, [string, string]> = {
  lavender: ["#ebe5fa", "#675087"], blue: ["#e0eafa", "#46668d"], peach: ["#fce5d7", "#85563e"],
  mint: ["#d9efe7", "#376b5c"], pink: ["#f7e0ea", "#8c4968"], yellow: ["#f6edcd", "#7b652a"],
};
const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekOrder = [1, 2, 3, 4, 5, 6, 0];
const defaultHours = { start: 540, end: 1020 };

function colorStyle(color: StaffColor) {
  const [background, ink] = colors[color] ?? colors.mint;
  return { backgroundColor: background, color: ink };
}

function Avatar({ member, mini = false }: { member: Staff; mini?: boolean }) {
  const names = member.name.trim().split(/\s+/);
  const letters = (names[0]?.[0] ?? "") + (names.length > 1 ? names.at(-1)?.[0] ?? "" : "");
  return <span aria-label={member.name} title={member.name} style={colorStyle(member.color)} className={`mg-avatar ${mini ? "mg-mini-avatar" : ""}`}>{letters.toUpperCase()}</span>;
}

function Status({ active }: { active: boolean }) {
  return <span className="mg-status" data-active={active}>{active ? "Active" : "Inactive"}</span>;
}

function Field({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  return <label className={`mg-field ${wide ? "mg-span" : ""}`}><span>{title}</span>{children}</label>;
}

function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <span className="mg-select-wrap"><select {...props} className="mg-select" /><ChevronDown size={16} aria-hidden="true" /></span>;
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return <label className="mg-switch-row"><input className="mg-switch" type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} /><span className="mg-switch-label">{label}</span></label>;
}

function RequestError({ message }: { message: string }) {
  return message ? <div className="mg-errors" role="alert">{message}</div> : null;
}

function Modal({ title, onClose, children, busy }: { title: string; onClose: () => void; children: ReactNode; busy: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} className="mg-dialog" aria-labelledby={titleId} onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    <div className="mg-modal-head"><h2 id={titleId}>{title}</h2><button type="button" className="mg-icon-btn" aria-label="Close" disabled={busy} onClick={onClose}><X size={19} /></button></div>
    <div className="mg-modal-body">{children}</div>
  </dialog>;
}

function FormActions({ busy, onClose, submit = "Save changes" }: { busy: boolean; onClose: () => void; submit?: string }) {
  return <div className="mg-form-actions"><button className="mg-btn" type="button" disabled={busy} onClick={onClose}>Cancel</button><button className="mg-btn mg-btn-primary" type="submit" disabled={busy}>{busy ? "Saving…" : submit}</button></div>;
}

async function mutate(path: string, method: string, body: unknown) {
  const response = await adminFetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) {
    const result = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(result.error || "Your changes could not be saved. Please try again.");
  }
}

function useSaving(onRefresh: ManagementProps["onRefresh"], notify: ManagementProps["notify"]): SaveControls {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const save: Save = async (action, message) => {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
      await onRefresh();
      notify(message);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your changes.");
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return { busy, error, save, reset: () => setError("") };
}

async function updateStaff(original: Staff, change: Partial<StaffInput> | ((member: Staff) => Partial<StaffInput>)) {
  // The API accepts full records. Merge with the latest record so an hours edit keeps profile changes.
  const response = await adminFetch("/api/bootstrap", { cache: "no-store" });
  if (!response.ok) throw new Error("Could not reload the team member. Try saving again.");
  const snapshot = await response.json() as Bootstrap;
  const latest = snapshot.staff.find(member => member.id === original.id);
  if (!latest) throw new Error("This team member is no longer in the workspace.");
  const edits = typeof change === "function" ? change(latest) : change;
  for (const field of Object.keys(edits) as (keyof StaffInput)[]) {
    if (JSON.stringify(original[field]) !== JSON.stringify(latest[field]) && JSON.stringify(edits[field]) !== JSON.stringify(latest[field])) {
      throw new Error("Another administrator changed these details. Reopen this editor with the latest values.");
    }
  }
  await mutate(`/api/staff/${encodeURIComponent(original.id)}`, "PUT", { ...latest, ...edits, _original: latest });
}

function Heading({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
  return <header className="mg-head"><div><h1>{title}</h1><p>{subtitle}</p></div>{children}</header>;
}

function AddButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button className="mg-btn mg-btn-primary" type="button" onClick={onClick}><Plus size={17} />{children}</button>;
}

function StaffEditor({ member, onClose, controls }: { member: Staff | null; onClose: () => void; controls: SaveControls }) {
  const [name, setName] = useState(member?.name ?? "");
  const [role, setRole] = useState(member?.role ?? "");
  const [phone, setPhone] = useState(member?.phone ?? "");
  const [showPhone, setShowPhone] = useState(member?.showPhone ?? false);
  const [color, setColor] = useState<StaffColor>(member?.color ?? "mint");
  const [active, setActive] = useState(member?.active ?? true);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const fields = { name: name.trim(), role: role.trim(), phone: phone.trim(), showPhone, color, active };
    const ok = await controls.save(async () => {
      if (!fields.name) throw new Error("Enter a name for this team member.");
      if (member) await updateStaff(member, fields);
      else await mutate("/api/staff", "POST", { ...fields, weekly: [null, ...Array.from({ length: 5 }, () => ({ ...defaultHours })), null], overrides: {} } satisfies StaffInput);
    }, member ? "Team member updated." : "Team member added.");
    if (ok) onClose();
  }
  return <Modal title={member ? "Edit team member" : "Add team member"} onClose={onClose} busy={controls.busy}>
    <form className="mg-form" onSubmit={submit}>
      <Field title="Full name"><input className="mg-input" value={name} onChange={e => setName(e.target.value)} maxLength={80} required autoComplete="off" /></Field>
      <Field title="Role (optional)"><input className="mg-input" placeholder="e.g. Hair stylist" value={role} onChange={e => setRole(e.target.value)} maxLength={80} /></Field>
      <Field title="Phone number (optional)"><input className="mg-input" type="tel" inputMode="tel" autoComplete="tel" placeholder="e.g. (781) 555-0123" value={phone} onChange={e => setPhone(e.target.value)} maxLength={40} /></Field>
      <Toggle checked={showPhone} onChange={setShowPhone} label="Show this number on the public website" />
      <p className="mg-muted">The number stays private until this switch is on. Customers will see a tap-to-call link on the team directory and profile.</p>
      <fieldset><legend className="mg-legend">Calendar color</legend><div className="mg-color-options">{(Object.keys(colors) as StaffColor[]).map(tint =>
        <label key={tint} className="mg-color-option" title={tint} style={colorStyle(tint)}>
          <input type="radio" name="staff-color" aria-label={tint} checked={color === tint} onChange={() => setColor(tint)} /><Check size={17} />
        </label>)}</div></fieldset>
      <Toggle checked={active} onChange={setActive} label="Accept new bookings" />
      {!member && <p className="mg-muted">New team members start with Monday–Friday hours, 9 am–5 pm. Assign services in the service menu.</p>}
      <RequestError message={controls.error} />
      <FormActions onClose={onClose} busy={controls.busy} submit={member ? "Save changes" : "Add team member"} />
    </form>
  </Modal>;
}

function Team({ data, controls }: { data: Bootstrap; controls: SaveControls }) {
  const [editor, setEditor] = useState<Staff | "new" | null>(null);
  const open = (value: Staff | "new") => { controls.reset(); setEditor(value); };
  return <>
    <Heading title="Team" subtitle="Manage the people customers can book."><AddButton onClick={() => open("new")}>Add team member</AddButton></Heading>
    {data.staff.length === 0 ? <div className="mg-card mg-empty">Add your first team member to start taking bookings.</div> : <div className="mg-team">
      {data.staff.map(member => {
        const count = data.services.filter(service => service.active && service.staffIds.includes(member.id)).length;
        return <article className="mg-card" key={member.id}>
          <div className="mg-team-card-top"><Avatar member={member} /><Status active={member.active} /></div>
          <div><h2>{member.name}</h2><p className="mg-role">{member.role}</p><p className="mg-role">{member.phone ? member.showPhone ? `Phone visible: ${member.phone}` : "Phone hidden from website" : "No phone number"}</p></div>
          <div className="mg-team-footer"><span>{count} {count === 1 ? "service" : "services"}</span><button className="mg-btn" type="button" aria-label={`Edit ${member.name}`} onClick={() => open(member)}><Pencil size={14} />Edit</button></div>
        </article>;
      })}
    </div>}
    {editor && <StaffEditor member={editor === "new" ? null : editor} controls={controls} onClose={() => setEditor(null)} />}
  </>;
}

function ServiceEditor({ service, data, controls, onClose }: { service: Service | null; data: Bootstrap; controls: SaveControls; onClose: () => void }) {
  const [form, setForm] = useState<ServiceInput>(service ?? { name: "", category: "", duration: 60, price: 0, active: true, staffIds: [] });
  const availableStaff = data.staff.filter(member => member.active || form.staffIds.includes(member.id));
  const categoriesId = useId();
  function edit<K extends keyof ServiceInput>(key: K, value: ServiceInput[K]) { setForm(prev => ({ ...prev, [key]: value })); }
  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await controls.save(async () => {
      const clean = { ...form, name: form.name.trim(), category: form.category.trim() };
      if (!clean.name) throw new Error("Enter a service name.");
      if (clean.active && !clean.staffIds.length) throw new Error("Assign a team member before accepting bookings for this service.");
      await mutate(service ? `/api/services/${encodeURIComponent(service.id)}` : "/api/services", service ? "PUT" : "POST", service ? { ...clean, _original: service } : clean);
    }, service ? "Service updated." : "Service added.");
    if (ok) onClose();
  }
  return <Modal title={service ? "Edit service" : "Add service"} busy={controls.busy} onClose={onClose}><form className="mg-form" onSubmit={submit}>
    <Field title="Service name"><input className="mg-input" required value={form.name} maxLength={80} onChange={e => edit("name", e.target.value)} /></Field>
    <Field title="Category (optional)"><input className="mg-input" list={categoriesId} placeholder="e.g. Hair" maxLength={80} value={form.category} onChange={e => edit("category", e.target.value)} /><datalist id={categoriesId}>{Array.from(new Set(data.services.map(s => s.category))).map(c => <option key={c} value={c} />)}</datalist></Field>
    <div className="mg-grid-form">
      <Field title="Duration (minutes)"><input className="mg-input" type="number" required min={5} max={720} step={1} value={Number.isFinite(form.duration) ? form.duration : ""} onChange={e => edit("duration", e.target.valueAsNumber)} /></Field>
      <Field title={`Price (${data.settings.currency})`}><input className="mg-input" type="number" required min={0} max={100000} step=".01" value={Number.isFinite(form.price) ? form.price : ""} onChange={e => edit("price", e.target.valueAsNumber)} /></Field>
    </div>
    <fieldset><legend className="mg-legend">Assigned team members</legend><div className="mg-choices">{availableStaff.map(member =>
      <label className="mg-choice" key={member.id}><input type="checkbox" checked={form.staffIds.includes(member.id)} onChange={e => edit("staffIds", e.target.checked ? [...form.staffIds, member.id] : form.staffIds.filter(id => id !== member.id))} />{member.name}{!member.active ? " (inactive)" : ""}</label>)}</div>
      {!availableStaff.length && <p className="mg-muted">Add a team member to make this service bookable.</p>}
    </fieldset>
    <Toggle label="Accept new bookings" checked={form.active} onChange={v => edit("active", v)} />
    <RequestError message={controls.error} /><FormActions busy={controls.busy} onClose={onClose} submit={service ? "Save changes" : "Add service"} />
  </form></Modal>;
}

function Services({ data, controls }: { data: Bootstrap; controls: SaveControls }) {
  const [editor, setEditor] = useState<Service | "new" | null>(null);
  const open = (value: Service | "new") => { controls.reset(); setEditor(value); };
  const price = new Intl.NumberFormat("en-US", { style: "currency", currency: data.settings.currency, minimumFractionDigits: 2, maximumFractionDigits: 2, trailingZeroDisplay: "stripIfInteger" });
  return <>
    <Heading title="Services" subtitle="Set your service menu, appointment lengths, and prices."><AddButton onClick={() => open("new")}>Add service</AddButton></Heading>
    <section className="mg-card">
      <div className="mg-card-top"><h2 className="mg-card-heading">Service menu</h2><span className="mg-muted">{data.services.length} {data.services.length === 1 ? "service" : "services"}</span></div>
      {data.services.length === 0 ? <div className="mg-empty">Add a service to build your menu.</div> : <div className="mg-table-wrap"><table className="mg-table"><thead><tr>
        <th>Service</th><th>Duration</th><th>Price</th><th>Team</th><th>Status</th><th aria-label="Actions" />
      </tr></thead><tbody>{data.services.map(service => {
        const staff = data.staff.filter(member => service.staffIds.includes(member.id));
        return <tr key={service.id}>
          <td><span className="mg-table-name"><span className="mg-service-icon"><Scissors size={17} /></span><span>{service.name}<small className="mg-muted mg-cell-sub">{service.category}</small></span></span></td>
          <td>{service.duration} min</td><td>{price.format(service.price)}</td>
          <td>{staff.length ? <div className="mg-team-chips" title={staff.map(s => s.name).join(", ")}>{staff.slice(0,3).map(person => <Avatar key={person.id} member={person} mini />)}{staff.length > 3 && <small>+{staff.length - 3}</small>}</div> : "Unassigned"}</td>
          <td><Status active={service.active} /></td><td><button className="mg-icon-btn" type="button" aria-label={`Edit ${service.name}`} onClick={() => open(service)}><Pencil size={16} /></button></td>
        </tr>;
      })}</tbody></table></div>}
    </section>
    {editor && <ServiceEditor service={editor === "new" ? null : editor} data={data} controls={controls} onClose={() => setEditor(null)} />}
  </>;
}

function timeInput(minutes: number) {
  if (!Number.isFinite(minutes)) return "";
  const value = minutes === 1440 ? 0 : minutes;
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

function parseTime(input: string, end: boolean) {
  if (!input) return NaN;
  const [h, m] = input.split(":").map(Number);
  return end && h === 0 && m === 0 ? 1440 : h * 60 + m;
}

function timeLabel(minutes: number) {
  const hour = Math.floor(minutes / 60) % 24;
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

function validHours(hours: Hours | null) {
  if (hours && (!Number.isFinite(hours.start) || !Number.isFinite(hours.end) || hours.start >= hours.end)) {
    throw new Error("Choose opening and closing times in order. For a midnight close, use 12:00 am.");
  }
}

function dateLabel(day: string) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

function TimeField({ value, onChange, label, end = false }: { value: number; onChange: (value: number) => void; label: string; end?: boolean }) {
  return <input type="time" className="mg-input" required aria-label={label} value={timeInput(value)} onInput={e => onChange(parseTime(e.currentTarget.value, end))} onChange={e => onChange(parseTime(e.currentTarget.value, end))} />;
}

type ExceptionEdit = { initialDate: string | null; startDate: string; hours: Hours | null };
function ExceptionEditor({ member, edit, controls, onClose }: { member: Staff; edit: ExceptionEdit; controls: SaveControls; onClose: () => void }) {
  const [date, setDate] = useState(edit.startDate);
  const [hours, setHours] = useState<Hours | null>(edit.hours);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await controls.save(async () => {
      validHours(hours);
      await updateStaff(member, latest => {
        if (edit.initialDate !== date && Object.hasOwn(latest.overrides, date)) throw new Error("This date already has custom hours. Edit the existing date instead.");
        const overrides = { ...latest.overrides };
        if (edit.initialDate) delete overrides[edit.initialDate];
        overrides[date] = hours;
        return { overrides };
      });
    }, "Date-specific availability saved.");
    if (ok) onClose();
  }
  return <Modal title={edit.initialDate ? "Edit date override" : "Add date override"} onClose={onClose} busy={controls.busy}>
    <form className="mg-form" onSubmit={submit}>
      <Field title="Date"><input className="mg-input" type="date" required value={date} onInput={e => setDate(e.currentTarget.value)} onChange={e => setDate(e.currentTarget.value)} /></Field>
      <Toggle label="Available for bookings" checked={hours !== null} onChange={active => setHours(active ? { ...defaultHours } : null)} />
      {hours && <div className="mg-grid-form">
        <Field title="Opening time"><TimeField label="Override opening time" value={hours.start} onChange={start => setHours({ ...hours, start })} /></Field>
        <Field title="Closing time"><TimeField end label="Override closing time" value={hours.end} onChange={end => setHours({ ...hours, end })} /></Field>
      </div>}
      <RequestError message={controls.error} /><FormActions busy={controls.busy} onClose={onClose} submit="Save override" />
    </form>
  </Modal>;
}

function ScheduleEditor({ member, today, controls }: { member: Staff; today: string; controls: SaveControls }) {
  const [weekly, setWeekly] = useState<WeeklyHours>(() => member.weekly.map(day => day ? { ...day } : null));
  const [baseline, setBaseline] = useState<WeeklyHours>(member.weekly);
  const [except, setExcept] = useState<ExceptionEdit | null>(null);
  const [scope, setScope] = useState<"weekly" | "override">("weekly");
  const [removing, setRemoving] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);
  const dirty = JSON.stringify(weekly) !== JSON.stringify(member.weekly);
  const allDates = Object.keys(member.overrides).sort();
  const hasPast = allDates.some(day => day < today);
  const dates = allDates.filter(day => showPast || day >= today);
  const changeDay = (index: number, hours: Hours | null) => setWeekly(prev => prev.map((day, i) => i === index ? hours : day));
  const open = (edit: ExceptionEdit) => { setScope("override"); controls.reset(); setExcept(edit); };
  const add = () => open({ initialDate: null, startDate: today, hours: null });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setScope("weekly");
    const ok = await controls.save(async () => {
      weekly.forEach(validHours);
      await updateStaff({ ...member, weekly: baseline }, { weekly });
    }, "Weekly hours updated.");
    if (ok) setBaseline(weekly);
  }
  async function remove(date: string) {
    setScope("override");
    const ok = await controls.save(async () => {
      await updateStaff(member, latest => {
        const overrides = { ...latest.overrides };
        delete overrides[date];
        return { overrides };
      });
    }, "Date restored to weekly hours.");
    if (ok) setRemoving(null);
  }
  return <div className="mg-layout">
    <form className="mg-card" onSubmit={submit}>
      <div className="mg-card-top"><div><h2 className="mg-card-heading">Weekly hours</h2><p className="mg-card-desc">The regular booking hours for {member.name}.</p></div></div>
      <div>{weekOrder.map(index => {
        const hours = weekly[index];
        const day = weekdays[index];
        return <div className="mg-weekday" key={day}>
          <Toggle label={day} checked={Boolean(hours)} onChange={active => changeDay(index, active ? { ...defaultHours } : null)} />
          {hours ? <><TimeField label={`${day} opening time`} value={hours.start} onChange={start => changeDay(index, { ...hours, start })} /><span aria-hidden="true" className="mg-muted">–</span>
            <TimeField label={`${day} closing time`} end value={hours.end} onChange={end => changeDay(index, { ...hours, end })} /></> : <span className="mg-day-off">Unavailable</span>}
        </div>;
      })}</div>
      {scope === "weekly" && controls.error && <div className="mg-card-body"><RequestError message={controls.error} /></div>}
      <div className="mg-action-line"><button type="submit" className="mg-btn mg-btn-primary" disabled={controls.busy || !dirty}>{controls.busy && scope === "weekly" ? "Saving…" : "Save weekly hours"}</button></div>
    </form>
    <section className="mg-card">
      <div className="mg-card-top"><div><h2 className="mg-card-heading">Date overrides</h2><p className="mg-card-desc">Use a day off or different hours for a specific date.</p></div></div>
      {dates.length ? <div>{dates.map(date => {
        const hours = member.overrides[date];
        return <div className="mg-override" key={date}><div><strong>{dateLabel(date)}</strong><small>{hours ? `${timeLabel(hours.start)} – ${timeLabel(hours.end)}` : "Day off"}</small></div><div>
          <button type="button" className="mg-icon-btn" aria-label={`Edit ${dateLabel(date)}`} onClick={() => open({ initialDate: date, startDate: date, hours })}><Pencil size={16} /></button>
          <button type="button" className="mg-icon-btn" aria-label={`Remove ${dateLabel(date)}`} disabled={controls.busy} onClick={() => { controls.reset(); setScope("override"); setRemoving(date); }}><Trash2 size={16} /></button>
        </div></div>;
      })}</div> : <div className="mg-empty mg-empty-icon"><CalendarDays aria-hidden="true" size={24} /><span>No {showPast ? "" : "upcoming "}date overrides.</span></div>}
      <div className="mg-action-line mg-split-actions">
        {hasPast && <button className="mg-text-btn" type="button" onClick={() => setShowPast(!showPast)}>{showPast ? "Hide past dates" : "Show past dates"}</button>}
        <button type="button" className="mg-btn" onClick={add}><Plus size={15} />Add date override</button>
      </div>
    </section>
    {except && <ExceptionEditor controls={controls} member={member} edit={except} onClose={() => setExcept(null)} />}
    {removing && <Modal title="Remove date override?" onClose={() => setRemoving(null)} busy={controls.busy}><div className="mg-form">
      <p className="mg-card-desc">{member.name} will return to their regular weekly hours on {dateLabel(removing)}.</p>
      <RequestError message={controls.error} /><div className="mg-form-actions"><button type="button" className="mg-btn" disabled={controls.busy} onClick={() => setRemoving(null)}>Keep override</button><button type="button" className="mg-btn mg-btn-primary" disabled={controls.busy} onClick={() => remove(removing)}>Remove override</button></div>
    </div></Modal>}
  </div>;
}

function Availability({ data, controls }: { data: Bootstrap; controls: SaveControls }) {
  const [selected, setSelected] = useState(data.staff.find(p => p.active)?.id ?? data.staff[0]?.id ?? "");
  const member = data.staff.find(p => p.id === selected);
  return <>
    <Heading title="Availability" subtitle={`Set each team member’s working hours in ${data.settings.timezone.replaceAll("_", " ")}.`} />
    {!data.staff.length ? <div className="mg-card mg-empty">Add a team member to set their availability.</div> : <>
      <div className="mg-person-select"><Field title="Team member"><Select value={selected} onChange={e => { controls.reset(); setSelected(e.target.value); }}>{data.staff.map(person => <option key={person.id} value={person.id}>{person.name}{person.active ? "" : " (inactive)"}</option>)}</Select></Field></div>
      {member && <ScheduleEditor key={member.id} today={data.today} member={member} controls={controls} />}
    </>}
  </>;
}

function availableValues(key: "timeZone" | "currency", fallback: string[], current: string) {
  const getValues = (Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
  return [...new Set([...(getValues ? getValues(key) : fallback), ...fallback, current])].sort();
}

function SettingsView({ settings, controls, onRefresh, notify }: { settings: Settings; controls: SaveControls } & Pick<ManagementProps, "onRefresh" | "notify">) {
  const [name, setName] = useState(settings.name);
  const [timezone, setTimezone] = useState(settings.timezone);
  const [currency, setCurrency] = useState(settings.currency);
  const savedLimit = settings.publicBookingLimit ?? DEFAULT_PUBLIC_BOOKING_LIMIT;
  const [bookingLimit, setBookingLimit] = useState(String(savedLimit));
  const limit = Number(bookingLimit);
  const limitHelpId = useId();
  const zones = availableValues("timeZone", ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Europe/London", "Asia/Tokyo", "UTC"], settings.timezone);
  const currencies = availableValues("currency", ["USD", "CAD", "GBP", "EUR", "JPY", "AUD"], settings.currency);
  const dirty = settings.name !== name.trim() || settings.timezone !== timezone || settings.currency !== currency || savedLimit !== limit;
  async function submit(e: FormEvent) {
    e.preventDefault();
    await controls.save(async () => {
      if (!name.trim()) throw new Error("Enter a business name.");
      if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new Error("Enter a booking limit from 1 to 20.");
      await mutate("/api/settings", "PATCH", { name: name.trim(), timezone, currency, publicBookingLimit: limit });
    }, "Business settings saved.");
  }
  return <>
    <Heading title="Settings" subtitle="Customize the booking workspace for your business." />
    <LogoSettings name={settings.name} logoUrl={settings.logoUrl} onRefresh={onRefresh} notify={notify} />
    <form className="mg-card mg-settings-card" onSubmit={submit}>
      <div className="mg-card-top"><div className="mg-titlebar"><span className="mg-service-icon"><Store size={18} /></span><h2 className="mg-card-heading">Business details</h2></div></div>
      <div className="mg-card-body mg-form">
        <Field title="Business name"><input className="mg-input" required maxLength={80} value={name} onChange={e => setName(e.target.value)} /></Field>
        <div className="mg-grid-form">
          <Field title="Business time zone"><Select value={timezone} onChange={e => setTimezone(e.target.value)}>{zones.map(z => <option value={z} key={z}>{z.replaceAll("_", " ")}</option>)}</Select></Field>
          <Field title="Price currency"><Select value={currency} onChange={e => setCurrency(e.target.value)}>{currencies.map(code => <option key={code} value={code}>{code}</option>)}</Select></Field>
        </div>
        <div>
          <Field title="Upcoming bookings per phone number">
            <input className="mg-input" type="number" min={1} max={20} step={1} required value={bookingLimit} onChange={e => setBookingLimit(e.target.value)} aria-describedby={limitHelpId} />
          </Field>
          <p id={limitHelpId} className="mg-card-desc">Set a limit from 1 to 20 for online bookings. Staff can book additional appointments in this workspace.</p>
        </div>
        <RequestError message={controls.error} />
      </div>
      <div className="mg-action-line"><button className="mg-btn mg-btn-primary" type="submit" disabled={controls.busy || !dirty}>{controls.busy ? "Saving…" : "Save settings"}</button></div>
    </form>
  </>;
}

function SectionBody({ section, data, onRefresh, notify }: ManagementProps) {
  const controls = useSaving(onRefresh, notify);
  if (section === "team") return <Team data={data} controls={controls} />;
  if (section === "services") return <Services data={data} controls={controls} />;
  if (section === "availability") return <Availability data={data} controls={controls} />;
  return <SettingsView settings={data.settings} controls={controls} onRefresh={onRefresh} notify={notify} />;
}

export default function Management(props: ManagementProps) {
  return <div className="mg-root"><SectionBody key={props.section} {...props} /></div>;
}
