import type { Hours, NewBooking, Service, Settings, Staff, StaffColor } from "./booking-types";
import { DEFAULT_PUBLIC_BOOKING_LIMIT } from "./booking-types";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function reject(message: string, status = 400): never { throw new ApiError(status, message); }
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) reject("Expected an object.");
  return value as Record<string, unknown>;
}
function textValue(value: unknown, label: string, max: number, optional = false): string {
  if (optional && (value === undefined || value === null)) return "";
  if (typeof value !== "string") reject(`Enter a valid ${label}.`);
  const cleaned = value.trim();
  if ((!cleaned && !optional) || cleaned.length > max) reject(`Enter a valid ${label} (up to ${max} characters).`);
  return cleaned;
}
function numberValue(value: unknown, label: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) reject(`Choose a valid ${label}.`);
  return value;
}
function activeValue(value: unknown): boolean {
  if (typeof value !== "boolean") reject("Choose an active status.");
  return value;
}
export function validDay(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) reject("Choose a valid date.");
  const day = Date.parse(value + "T12:00:00Z");
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== value) reject("Choose a valid date.");
  return value;
}
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(day + "T12:00:00Z") + 86400000 * days).toISOString().slice(0, 10);
}
function hoursValue(value: unknown): Hours | null {
  if (value === null) return null;
  const o = record(value);
  const start = numberValue(o.start, "opening time", 0, 1439);
  const end = numberValue(o.end, "closing time", 1, 1440);
  if (end <= start) reject("Closing time must be after opening time.");
  return { start, end };
}
export function staffValue(id: string, raw: unknown): Staff {
  const o = record(raw);
  const phone = typeof o.phone === "string" ? o.phone.trim() : "";
  const digits = phone.replace(/\D/g, "");
  if (phone && (!/^\+?[0-9 ().-]+$/.test(phone) || digits.length < 7 || digits.length > 15 || phone.length > 40)) reject("Enter a phone number with 7–15 digits.");
  if (o.showPhone !== undefined && typeof o.showPhone !== "boolean") reject("Choose whether to show this phone number.");
  if (o.showPhone && !phone) reject("Add a phone number before showing it on the website.");
  const colors: StaffColor[] = ["lavender", "blue", "peach", "mint", "pink", "yellow"];
  if (!colors.includes(o.color as StaffColor)) reject("Choose a team color.");
  if (!Array.isArray(o.weekly) || o.weekly.length !== 7) reject("Set the hours for all seven weekdays.");
  const overrides = record(o.overrides);
  if (Object.keys(overrides).length > 1500) reject("Limit date-specific changes to 1,500 days.");
  return { id, name: textValue(o.name, "staff name", 80), role: textValue(o.role, "role", 80, true), active: activeValue(o.active), color: o.color as StaffColor, weekly: o.weekly.map(hoursValue), overrides: Object.fromEntries(Object.entries(overrides).map(([day, h]) => [validDay(day), hoursValue(h)])), phone, showPhone: Boolean(o.showPhone) };
}
export function serviceValue(id: string, raw: unknown, staff: Staff[]): Service {
  const o = record(raw);
  const active = activeValue(o.active);
  const people = o.staffIds;
  if (!Array.isArray(people) || people.some(x => typeof x !== "string" || !staff.some(s => s.id === x))) reject("Choose valid staff for this service.");
  if (active && !people.length) reject("Assign at least one staff member to this service.");
  if (typeof o.price !== "number" || !Number.isFinite(o.price) || o.price < 0 || o.price > 100_000 || Math.abs(o.price - Math.round(o.price * 100) / 100) > 0.000000001) reject("Enter a price from 0 to 100,000 with up to two decimal places.");
  return { id, name: textValue(o.name, "service name", 80), category: textValue(o.category, "category", 80, true), duration: numberValue(o.duration, "duration (5 to 720 minutes)", 5, 720), price: o.price, staffIds: [...new Set(people)], active };
}
export function settingsValue(current: Settings, patch: unknown): Settings {
  const o = { ...current, ...record(patch) };
  const name = textValue(o.name, "business name", 80);
  const timezone = textValue(o.timezone, "time zone", 100);
  try { new Intl.DateTimeFormat("en-US", { timeZone: timezone }); } catch { reject("Choose a valid time zone."); }
  const currency = textValue(o.currency, "currency", 3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency) || !(Intl.supportedValuesOf("currency") as string[]).includes(currency)) reject("Choose a valid currency.");
  const publicBookingLimit = o.publicBookingLimit === undefined
    ? DEFAULT_PUBLIC_BOOKING_LIMIT
    : numberValue(o.publicBookingLimit, "booking limit from 1 to 20", 1, 20);
  return { name, timezone, currency, publicBookingLimit };
}
export type ValidBooking = NewBooking & { email: string; notes: string };
export function serviceIdsValue(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) reject("Choose between one and eight services.");
  const ids = value.map(id => textValue(id, "service", 100));
  if (new Set(ids).size !== ids.length) reject("Choose each service only once.");
  return ids;
}
export function bookingValue(raw: unknown): ValidBooking {
  const o = record(raw);
  const email = textValue(o.email, "email address", 254, true);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) reject("Enter a valid email address.");
  const phone = textValue(o.phone, "phone number", 40);
  const digits = phone.replace(/\D/g,"");
  if (!/^\+?[0-9 ().-]+$/.test(phone) || digits.length < 7 || digits.length > 15) reject("Enter a phone number with 7 to 15 digits.");
  const start = numberValue(o.start, "appointment time", 0, 1439);
  if (start % 15) reject("Choose an available appointment time.");
  const expected: Pick<NewBooking,"expectedPrice"|"expectedDuration"|"expectedCurrency"> = {};
  if (o.expectedPrice !== undefined) {
    if (typeof o.expectedPrice !== "number" || !Number.isFinite(o.expectedPrice)) reject("Review the service price.");
    expected.expectedPrice = o.expectedPrice;
  }
  if (o.expectedDuration !== undefined) expected.expectedDuration = numberValue(o.expectedDuration,"service duration",5,720);
  if (o.expectedCurrency !== undefined) expected.expectedCurrency = textValue(o.expectedCurrency,"currency",3);
  const serviceId = textValue(o.serviceId, "service", 100);
  const serviceIds = o.serviceIds === undefined ? [serviceId] : serviceIdsValue(o.serviceIds);
  if (serviceIds[0] !== serviceId) reject("The first selected service does not match the appointment.");
  return { ...expected, date: validDay(o.date), start, serviceId, serviceIds, staffId: textValue(o.staffId, "staff member", 100), clientName: textValue(o.clientName, "client name", 100), email, phone, notes: textValue(o.notes, "notes", 2000, true) };
}
export function localClock(timezone: string, now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now).map(x => [x.type, x.value]));
  return { today: parts.year + "-" + parts.month + "-" + parts.day, minute: Number(parts.hour) * 60 + Number(parts.minute) };
}
export function workingHours(staff: Staff, day: string): Hours | null {
  return Object.hasOwn(staff.overrides, day) ? staff.overrides[day] : staff.weekly[new Date(day + "T12:00:00Z").getUTCDay()];
}
// On a daylight-saving transition, omit ambiguous and nonexistent local appointment intervals.
export function stableWallTimes(day: string, timezone: string): (start: number, end: number) => boolean {
  const midnight = Date.parse(day + "T00:00:00Z");
  const formatter = new Intl.DateTimeFormat("en-US", { timeZone: timezone, timeZoneName: "longOffset" });
  function offsetAt(utc: number): number {
    const text = formatter.formatToParts(new Date(utc)).find(x => x.type === "timeZoneName")?.value || "GMT";
    const m = /GMT([+-])(\d\d):(\d\d)/.exec(text);
    return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  }
  const offsets = [...new Set([offsetAt(midnight - 86400000), offsetAt(midnight + 129600000)])];
  if (offsets.length === 1) return () => true;
  // Both endpoints (including the exact end time) must identify one continuous real-time interval.
  const candidates = (minute: number) => offsets.filter(o => offsetAt(midnight + (minute - o) * 60000) === o);
  return (start, end) => {
    const a = candidates(start), b = candidates(end);
    return a.length === 1 && b.length === 1 && a[0] === b[0];
  };
}
