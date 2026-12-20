import type { Booking, Bootstrap, Service, Settings, Slot, Staff } from "./booking-types";
import type { ValidBooking } from "./server-validation";
import { DEFAULT_PUBLIC_BOOKING_LIMIT } from "./booking-types";
import { equivalentPhoneDigits, PHONE_DIGITS_SQL } from "./booking-phone";
import { publicRequestDelay } from "./public-booking-rate";
import { brandedSettings } from "./booking-branding";
import { createDemo, createFendiDemo } from "./server-seed";
import { site } from "./site-data";
import { addDays, ApiError, bookingValue, localClock, reject, serviceIdsValue, serviceValue, settingsValue, stableWallTimes, staffValue, validDay, workingHours } from "./server-validation";

type Access = { admin: boolean; demo: boolean; fendiPreview: boolean; bucket?: R2Bucket; identity?: Bootstrap["identity"] };
type BookingRow = { id: string; day: string; start: number; end: number; staff_id: string; service_id: string; status: Booking["status"]; details: string; fingerprint: string | null; cancel_token: string | null };
type EntityRow = { data: string };
const JSON_HEADERS = { "Cache-Control": "private, no-store", "Content-Type": "application/json; charset=utf-8" };
const reply = (value: unknown, status = 200, headers: Record<string,string> = {}) => new Response(JSON.stringify(value), { status, headers: {...JSON_HEADERS,...headers} });
const apiNotFound = () => reject("This resource could not be found.", 404);
function unpack(row: BookingRow): Booking {
  return { ...JSON.parse(row.details), id: row.id, staffId: row.staff_id, serviceId: row.service_id, date: row.day, start: row.start, end: row.end, status: row.status };
}
function details(booking: Booking): string {
  const { staffName, serviceName, serviceIds, serviceNames, price, currency = "USD", clientName, email, phone, notes } = booking;
  return JSON.stringify({ staffName, serviceName, serviceIds, serviceNames, price, currency, clientName, email, phone, notes });
}
async function getSettings(db: D1Database, demo: boolean, fendiPreview: boolean): Promise<Settings> {
  const current = () => db.prepare("SELECT data FROM workspace WHERE id = 'business'").first<EntityRow>();
  const row = await current();
  if (row) return JSON.parse(row.data);
  const defaultSettings = { name: fendiPreview ? site.name : demo ? "Studio North" : "My business", currency: site.currency, timezone: site.timeZone };
  const statements: D1PreparedStatement[] = [];
  const uninitialized = " WHERE NOT EXISTS (SELECT 1 FROM workspace WHERE id = 'business')";
  // All rows, including the initialization marker, commit together. A second visitor cannot seed again.
  if (demo) {
    const seed = fendiPreview ? createFendiDemo() : createDemo(localClock(defaultSettings.timezone).today);
    for (const [table, rows] of [["staff", seed.staff], ["services", seed.services]] as const) {
      for (const item of rows) statements.push(db.prepare("INSERT INTO " + table + " (id, data) SELECT ?, ?" + uninitialized).bind(item.id, JSON.stringify(item)));
    }
    for (const b of seed.bookings) {
      statements.push(db.prepare("INSERT INTO appointments (id, staff_id, service_id, day, start, end, status, details) SELECT ?, ?, ?, ?, ?, ?, ?, ?" + uninitialized).bind(b.id, b.staffId, b.serviceId, b.date, b.start, b.end, b.status, details(b)));
    }
  }
  statements.push(db.prepare("INSERT OR IGNORE INTO workspace(id, data) VALUES ('business', ?)").bind(JSON.stringify(defaultSettings)));
  await db.batch(statements);
  return JSON.parse((await current())!.data);
}
async function readList<T>(db: D1Database, table: "staff" | "services"): Promise<T[]> {
  const { results } = await db.prepare("SELECT data FROM " + table + " ORDER BY rowid").all<EntityRow>();
  return results.map(row => JSON.parse(row.data));
}

function publicServicesFor(staff: Staff[], services: Service[]): Service[] {
  const activeIds = new Set(staff.filter(member => member.active).map(member => member.id));
  return services.filter(service => service.active && service.staffIds.some(id => activeIds.has(id))).map(service => ({
    id: service.id, name: service.name, category: service.category, duration: service.duration, price: service.price,
    active: true, staffIds: service.staffIds.filter(id => activeIds.has(id)),
  }));
}

/** The directory follows the active, service-assigned roster. Reading the homepage
 * must never initialize a workspace or store personal information. */
export async function readWebsiteCatalog(db: D1Database) {
  const [staff, services] = await Promise.all([readList<Staff>(db, "staff"), readList<Service>(db, "services")]);
  const available = publicServicesFor(staff, services);
  const bookable = new Set(available.flatMap(service => service.staffIds));
  return {
    staff: staff.filter(member => bookable.has(member.id)),
    services: available,
    // An inactive menu is an intentional admin choice. Do not bring back sample rows.
    configured: staff.length > 0 || services.length > 0,
  };
}

export async function loadDirectoryCatalog(config: Cloudflare.Env) {
  if (!config.DB) return {staff: [], services: []};
  await getSettings(config.DB, config.BOOKING_DEMO_DATA === "true", config.BOOKING_FENDI_PREVIEW !== "false");
  return readWebsiteCatalog(config.DB);
}
async function readEntity(db: D1Database, table: "staff" | "services", id: string): Promise<EntityRow | null> {
  return db.prepare("SELECT data FROM " + table + " WHERE id = ?").bind(id).first<EntityRow>();
}
async function readBody(req: Request): Promise<unknown> {
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") reject("Send JSON data.", 415);
  const length = Number(req.headers.get("content-length"));
  if (length > 100000) reject("The update is too large.", 413);
  const reader = req.body?.getReader();
  if (!reader) return reject("The request contained invalid JSON.");
  const chunks: string[] = [], decoder = new TextDecoder();
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > 100000) {
        await reader.cancel();
        reject("The update is too large.", 413);
      }
      chunks.push(decoder.decode(part.value, {stream: true}));
    }
    chunks.push(decoder.decode());
  } finally {
    reader.releaseLock();
  }
  try { return JSON.parse(chunks.join("")); } catch { return reject("The request contained invalid JSON."); }
}
async function slotsFor(db: D1Database, settings: Settings, day: string, serviceIds: string[]): Promise<Slot[]> {
  const clock = localClock(settings.timezone);
  if (day < clock.today || day > addDays(clock.today, 365)) return [];
  if (!serviceIds.length) return [];
  const rows = await Promise.all(serviceIds.map(id => readEntity(db, "services", id)));
  if (rows.some(row => !row)) return [];
  const services: Service[] = rows.map(row => JSON.parse(row!.data));
  if (services.some(service => !service.active)) return [];
  const duration = services.reduce((total, service) => total + service.duration, 0);
  if (duration > 720) return [];
  const [team, busy] = await Promise.all([
    readList<Staff>(db, "staff"),
    db.prepare("SELECT staff_id, start, end FROM appointments WHERE day = ? AND status != 'cancelled'").bind(day).all<{ staff_id: string; start: number; end: number }>(),
  ]);
  const validTime = stableWallTimes(day, settings.timezone);
  const slots: Slot[] = [];
  for (const staff of team) {
    if (!staff.active || services.some(service => !service.staffIds.includes(staff.id))) continue;
    const hours = workingHours(staff, day);
    if (!hours) continue;
    const blocks = busy.results.filter(b => b.staff_id === staff.id);
    const first = Math.max(hours.start, day === clock.today ? clock.minute + 1 : 0);
    for (let start = Math.ceil(first / 15) * 15; start + duration <= hours.end; start += 15) {
      const end = start + duration;
      if (validTime(start, end) && !blocks.some(b => b.start < end && b.end > start)) slots.push({ staffId: staff.id, start });
    }
  }
  return slots.sort((a,b) => a.start - b.start);
}
async function digest(value: string) {
  const buffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(buffer)].map(x => x.toString(16).padStart(2, "0")).join("");
}
// Look for the Nth matching record, without counting or returning customer history.
// Read the current business policy inside the same write as the slot reservation.
const phoneAtLimitQuery = `SELECT 1 FROM appointments
  WHERE status = 'confirmed' AND ${PHONE_DIGITS_SQL} IN (?,?,?)
    AND day >= ? AND (day > ? OR start > ?)
  LIMIT 1 OFFSET (SELECT COALESCE(json_extract(data,'$.publicBookingLimit'),${DEFAULT_PUBLIC_BOOKING_LIMIT}) - 1
    FROM workspace WHERE id = 'business')`;

async function createBooking(db: D1Database, settings: Settings, input: ValidBooking, key: string | null, admin: boolean) {
  if (key && !/^[\w-]{16,100}$/.test(key)) reject("Invalid booking request identifier.");
  // An old single-service request retried after the upgrade must still identify
  // the same appointment, even though validation now also fills in serviceIds.
  const fingerprint = key ? await digest(JSON.stringify(input.serviceIds?.length === 1 ? {...input, serviceIds:undefined} : input)) : null;
  async function previous() {
    if (!key) return null;
    const row = await db.prepare("SELECT * FROM appointments WHERE request_key = ?").bind(key).first<BookingRow>();
    if (row && row.fingerprint !== fingerprint) reject("This request identifier was already used.", 409);
    return row;
  }
  const replay = await previous();
  if (replay) return reply({ booking: unpack(replay), ...(replay.cancel_token && !admin ? { cancelToken: replay.cancel_token } : {}) });
  const clock = localClock(settings.timezone);
  if (input.date < clock.today || (input.date === clock.today && input.start <= clock.minute) || input.date > addDays(clock.today,365)) reject("Choose a future appointment within the next year.", 409);
  const serviceIds = input.serviceIds ?? [input.serviceId];
  const [staffRow, ...serviceRows] = await Promise.all([readEntity(db, "staff", input.staffId), ...serviceIds.map(id => readEntity(db, "services", id))]);
  if (!staffRow || serviceRows.some(row => !row)) reject("The selected service or staff member is unavailable.", 409);
  const staff: Staff = JSON.parse(staffRow.data), services: Service[] = serviceRows.map(row => JSON.parse(row!.data));
  const price = Math.round(services.reduce((total, service) => total + service.price, 0) * 100) / 100;
  const duration = services.reduce((total, service) => total + service.duration, 0);
  const { expectedPrice, expectedCurrency, expectedDuration, ...customer } = input;
  if ((expectedPrice !== undefined && expectedPrice !== price) || (expectedDuration !== undefined && expectedDuration !== duration) || (expectedCurrency !== undefined && expectedCurrency !== settings.currency)) reject("Service details changed. Refresh and review the updated services before booking.",409);
  const end = input.start + duration, hours = workingHours(staff, input.date);
  if (!staff.active || services.some(service => !service.active || !service.staffIds.includes(staff.id)) || duration > 720 || !hours || input.start < hours.start || end > hours.end || !stableWallTimes(input.date,settings.timezone)(input.start,end)) reject("This appointment time is unavailable. Choose a different time.", 409);
  const booking: Booking = { ...customer, serviceIds, serviceNames: services.map(service => service.name), currency: settings.currency, id: crypto.randomUUID(), end, price, serviceName: services.map(service => service.name).join(" + "), staffName: staff.name, status: "confirmed" };
  const cancelToken = admin ? null : [...crypto.getRandomValues(new Uint8Array(32))].map(byte => byte.toString(16).padStart(2,"0")).join("");
  // The availability, configuration and overlap predicates all run inside the same SQLite write.
  // Adjacent appointments are allowed, and different staff can accept overlapping bookings.
  const phoneArgs = admin ? [] : [...equivalentPhoneDigits(input.phone),clock.today,clock.today,clock.minute];
  const phoneGuard = admin ? "" : " AND NOT EXISTS (" + phoneAtLimitQuery + ")";
  const serviceGuards = services.map(() => " AND EXISTS (SELECT 1 FROM services WHERE id = ? AND data = ?)").join("");
  const serviceGuardArgs = services.flatMap((service, index) => [service.id, serviceRows[index]!.data]);
  const result = await db.prepare(`INSERT OR IGNORE INTO appointments (id, staff_id, service_id, day, start, end, status, details, request_key, fingerprint, cancel_token)
    SELECT ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM staff WHERE id = ? AND data = ?)
      ${serviceGuards}
      AND EXISTS (SELECT 1 FROM workspace WHERE id = 'business' AND json_extract(data,'$.timezone') = ? AND json_extract(data,'$.currency') = ?)
      AND NOT EXISTS (SELECT 1 FROM appointments WHERE staff_id = ? AND day = ? AND status != 'cancelled' AND start < ? AND end > ?)` + phoneGuard)
    .bind(booking.id, staff.id, services[0].id, input.date, input.start, end, details(booking), key, fingerprint, cancelToken,
       staff.id, staffRow.data, ...serviceGuardArgs, settings.timezone, settings.currency, staff.id, input.date, end, input.start, ...phoneArgs).run();
  if (result.meta.changes === 1) return reply({ booking, ...(cancelToken ? {cancelToken} : {}) }, 201);
  const duplicate = await previous();
  if (duplicate) return reply({ booking: unpack(duplicate), ...(duplicate.cancel_token && !admin ? {cancelToken: duplicate.cancel_token} : {}) });
  if (!admin && await db.prepare(phoneAtLimitQuery).bind(...phoneArgs).first()) {
    return reply({error:"Please contact the business to arrange this appointment."},429);
  }
  return reject("That time is no longer available. Choose another time.", 409);
}
async function changeStatus(db: D1Database, id: string, body: unknown) {
  const status = (body as Partial<Booking> | null)?.status;
  if (!status || !["confirmed","completed","cancelled"].includes(status)) reject("Choose a valid booking status.");
  const row = await db.prepare("SELECT * FROM appointments WHERE id = ?").bind(id).first<BookingRow>();
  if (!row) return apiNotFound();
  const expectedStatus = (body as {expectedStatus?: string} | null)?.expectedStatus;
  if (expectedStatus && row.status !== expectedStatus && row.status !== status) reject("This appointment changed. Refresh and try again.",409);
  if (row.status === status) return reply({booking: unpack(row)});
  if (row.status === "cancelled") reject("This booking was cancelled. Create a new booking to reserve a time.", 409);
  const result = await db.prepare("UPDATE appointments SET status = ?, cancel_token = CASE WHEN ? = 'confirmed' THEN cancel_token ELSE NULL END WHERE id = ? AND status = ?").bind(status,status,id,row.status).run();
  if (!result.meta.changes) reject("This appointment changed. Refresh and try again.", 409);
  return reply({booking: unpack({...row,status})});
}
async function customerCancellation(db: D1Database, settings: Settings, preview: boolean, action: string, body: unknown) {
  const token = (body as {token?:unknown} | null)?.token;
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) reject("This cancellation link is invalid or has already been used.",404);
  const row = await db.prepare("SELECT * FROM appointments WHERE cancel_token = ?").bind(token).first<BookingRow>();
  if (!row) return apiNotFound();
  const clock = localClock(settings.timezone);
  const future = row.day > clock.today || (row.day === clock.today && row.start > clock.minute);
  if (action === "lookup") {
    const booking = unpack(row);
    return reply({appointment:{date:booking.date,start:booking.start,end:booking.end,serviceName:booking.serviceName,staffName:booking.staffName,status:booking.status,canCancel:booking.status === "confirmed" && future},timezone:settings.timezone,preview});
  }
  if (action === "confirm") {
    if (row.status !== "confirmed" || !future) reject("This appointment can no longer be cancelled online. Please contact the studio.",409);
    const changed = await db.prepare("UPDATE appointments SET status = 'cancelled', cancel_token = NULL WHERE id = ? AND cancel_token = ? AND status = 'confirmed'").bind(row.id,token).run();
    if (!changed.meta.changes) reject("This appointment changed. Refresh and try again.",409);
    return reply({cancelled:true});
  }
  return apiNotFound();
}
export async function handleBookingRequest(request: Request, db: D1Database, access: Access): Promise<Response> {
  try {
    const url = new URL(request.url);
    const [,api,resource,id,extra] = url.pathname.split("/");
    if (api !== "api" || extra !== undefined) return apiNotFound();
    const method = request.method;
    if (!["GET","POST","PUT","PATCH"].includes(method)) return reject("Method not allowed.",405);
    if (method !== "GET" && request.headers.has("origin") && request.headers.get("origin") !== url.origin) reject("Cross-origin updates are not allowed.",403);
    const publicRoute = (method === "GET" && (resource === "bootstrap" || resource === "slots") && !id) || (method === "POST" && ((resource === "bookings" && !id) || (resource === "cancellations" && (id === "lookup" || id === "confirm"))));
    if (!publicRoute && !access.admin) reject("Sign in with the business administrator account.",403);
    if (!access.admin && method === "POST" && resource === "bookings" && !id) {
      const delay = await publicRequestDelay(request,db);
      if (delay) return reply({error:"There have been several online booking attempts. Please try again shortly."},429,{"Retry-After":String(delay)});
    }
    const settings = await getSettings(db,access.demo,access.fendiPreview);
    if (method === "POST" && resource === "cancellations" && (id === "lookup" || id === "confirm")) return await customerCancellation(db,settings,true,id,await readBody(request));
    if (method === "GET" && resource === "bootstrap" && !id) {
      const visibleSettings = access.admin ? settings : {name:settings.name,timezone:settings.timezone,currency:settings.currency};
      const [staff,services,branding] = await Promise.all([
        readList<Staff>(db,"staff"), readList<Service>(db,"services"), brandedSettings(visibleSettings,access.bucket)
      ]);
      const activeStaff = staff.filter(s => s.active);
      const publicServices = publicServicesFor(activeStaff,services);
      // Public schedule information is provided only by the available-slot endpoint.
      const publicStaff: Staff[] = activeStaff.map(person => ({
        id: person.id, name: person.name, role: person.role, color: person.color, active: true, weekly: [], overrides:{},
      }));
      const bootstrap: Bootstrap = { settings:branding, preview:true, staff: access.admin ? staff : publicStaff, services: access.admin ? services : publicServices, today: localClock(settings.timezone).today, isAdmin: access.admin, ...(access.admin && access.identity ? {identity: access.identity} : {}) };
      return reply(bootstrap);
    }
    if (method === "GET" && resource === "slots" && !id) {
      const rawIds = url.searchParams.get("serviceIds");
      const serviceIds = rawIds === null ? (url.searchParams.get("serviceId") ? [url.searchParams.get("serviceId")!] : []) : serviceIdsValue(rawIds.split(","));
      return reply({slots: await slotsFor(db,settings,validDay(url.searchParams.get("date")),serviceIds)});
    }
    if (resource === "bookings") {
      if (!id && method === "POST") {
        if (!access.demo) reject("Online appointments are unavailable. Please call the salon to book.",403);
        return await createBooking(db,settings,bookingValue(await readBody(request)),request.headers.get("Idempotency-Key"),access.admin);
      }
      if (!id && method === "GET") {
        const from = validDay(url.searchParams.get("from")), to = validDay(url.searchParams.get("to"));
        if (from > to || to > addDays(from,366)) reject("Select a date range of up to one year.");
        const rows = await db.prepare("SELECT * FROM appointments WHERE day BETWEEN ? AND ? ORDER BY day, start, staff_id").bind(from,to).all<BookingRow>();
        return reply({bookings: rows.results.map(unpack)});
      }
      if (id && method === "PATCH") return await changeStatus(db,id,await readBody(request));
    }
    if ((resource === "staff" || resource === "services") && ((!id && method === "POST") || (id && method === "PUT"))) {
      const old = id ? await readEntity(db,resource,id) : null;
      if (id && !old) return apiNotFound();
      const itemId = id ?? crypto.randomUUID(), body = await readBody(request);
      const value = resource === "staff" ? staffValue(itemId,body) : serviceValue(itemId,body,await readList<Staff>(db,"staff"));
      if (id && old) {
        const previous = (body as { _original?: Staff | Service })._original;
        if (previous && JSON.stringify(previous) !== old.data) reject("Another update was saved. Refresh and try again.",409);
        const result = await db.prepare("UPDATE " + resource + " SET data = ? WHERE id = ? AND data = ?").bind(JSON.stringify(value),id,old.data).run();
        if (!result.meta.changes) reject("Another update was saved. Refresh and try again.",409);
      } else {
        await db.prepare("INSERT INTO " + resource + " (id,data) VALUES (?,?)").bind(itemId,JSON.stringify(value)).run();
      }
      return reply({[resource === "staff" ? "staff" : "service"]: value}, id ? 200 : 201);
    }
    if (resource === "settings" && method === "PATCH" && !id) {
      const updated = settingsValue(settings,await readBody(request));
      // Existing bookings store local business times. A timezone change would reinterpret them.
      const changesZone = updated.timezone !== settings.timezone;
      const result = await db.prepare("UPDATE workspace SET data = ? WHERE id = 'business' AND data = ? AND (? = 0 OR NOT EXISTS (SELECT 1 FROM appointments))").bind(JSON.stringify(updated),JSON.stringify(settings),changesZone ? 1 : 0).run();
      if (!result.meta.changes && changesZone && await db.prepare("SELECT 1 FROM appointments LIMIT 1").first()) reject("The time zone is fixed once bookings exist so their scheduled times stay accurate.",409);
      if (!result.meta.changes) reject("Settings changed. Refresh and try again.",409);
      return reply({settings:await brandedSettings(updated,access.bucket)});
    }
    return apiNotFound();
  } catch (err) {
    if (err instanceof ApiError) return reply({error: err.message}, err.status);
    console.error("Booking request failed", err instanceof Error ? err.name : "unknown");
    return reply({error: "The booking system could not complete this request. Please try again."},500);
  }
}
