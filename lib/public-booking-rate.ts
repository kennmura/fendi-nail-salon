import { Buffer } from "node:buffer";
import { isIP } from "node:net";

const WINDOW_MS = 10 * 60_000;
const ATTEMPTS_PER_WINDOW = 10;
const MAX_SOURCE_COUNTERS = 8192;

function connectingAddress(request: Request): string | null {
  // This non-HTTP Cloudflare property is attached by the Workers runtime.
  // A proxy without a usable visitor address must not put every guest in one bucket.
  if (!(request as Request & {cf?: {colo?: string}}).cf?.colo) return null;
  const value = request.headers.get("CF-Connecting-IP")?.trim().toLowerCase();
  if (!value || !isIP(value)) return null;
  if (isIP(value) === 4) {
    if (/^(?:0|10|127)\.|^192\.168\.|^172\.(?:1[6-9]|2\d|3[01])\.|^169\.254\./.test(value)) return null;
    return value;
  }
  const ip = new URL("http://[" + value + "]").hostname.slice(1,-1);
  if (ip === "::" || ip === "::1" || ip === "2a06:98c0:3600::103" || /^(?:fc|fd|fe[89ab])/.test(ip)) return null;
  return ip;
}

async function sourceKey(db: D1Database, address: string, window: number): Promise<string> {
  // Generate on first use, once per installation. Never send this row through the catalog API.
  const find = () => db.prepare("SELECT data FROM workspace WHERE id = 'booking-rate-secret'").first<string>("data");
  let secret = await find();
  if (!secret) {
    const generated = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
    await db.prepare("INSERT OR IGNORE INTO workspace(id,data) VALUES ('booking-rate-secret',?)").bind(generated).run();
    secret = await find();
  }
  if (!secret) throw new Error("Booking rate configuration is unavailable.");
  const key = await crypto.subtle.importKey("raw",Buffer.from(secret,"hex"),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const mac = await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(window + "|" + address));
  return Buffer.from(mac).toString("hex");
}

/** Returns seconds until a new attempt is allowed, or zero to proceed. */
export async function publicRequestDelay(request: Request, db: D1Database): Promise<number> {
  const address = connectingAddress(request);
  if (!address) return 0;
  const now = Date.now();
  const endsAt = (Math.floor(now / WINDOW_MS) + 1) * WINDOW_MS;
  const key = await sourceKey(db,address,endsAt);
  // Expire old windows and bound disk use even during unusually high traffic.
  // Prefer replacing the oldest counter to blocking an unrelated new visitor.
  const [, , result] = await db.batch([
    db.prepare("DELETE FROM public_booking_attempts WHERE expires_at <= ?").bind(now),
    db.prepare(`DELETE FROM public_booking_attempts WHERE source_key = (
      SELECT source_key FROM public_booking_attempts ORDER BY expires_at, rowid LIMIT 1)
      AND (SELECT count(*) FROM public_booking_attempts) >= ?
      AND NOT EXISTS (SELECT 1 FROM public_booking_attempts WHERE source_key = ?)`).bind(MAX_SOURCE_COUNTERS,key),
    db.prepare(`INSERT INTO public_booking_attempts (source_key,expires_at,attempts) VALUES (?,?,1)
      ON CONFLICT(source_key) DO UPDATE SET attempts = attempts + 1
      WHERE attempts < ?`).bind(key,endsAt,ATTEMPTS_PER_WINDOW),
  ]);
  return result.meta.changes === 1 ? 0 : Math.max(1,Math.ceil((endsAt - now) / 1000));
}
