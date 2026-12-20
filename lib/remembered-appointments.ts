/** Same-browser access to customer bookings. Only cancellation capabilities are stored. */
export const REMEMBERED_APPOINTMENTS_KEY = "studio-remembered-appointments-v1";
export const REMEMBERED_APPOINTMENTS_EVENT = "studio-remembered-appointments-change";
const validToken = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

export function readRememberedAppointments(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const saved = JSON.parse(window.localStorage.getItem(REMEMBERED_APPOINTMENTS_KEY) || "[]");
    return Array.isArray(saved) ? [...new Set(saved.filter(validToken))].slice(0, 20) : [];
  } catch { return []; }
}

function writeRememberedAppointments(tokens: string[]): boolean {
  try {
    if (tokens.length) window.localStorage.setItem(REMEMBERED_APPOINTMENTS_KEY, JSON.stringify(tokens));
    else window.localStorage.removeItem(REMEMBERED_APPOINTMENTS_KEY);
    window.dispatchEvent(new Event(REMEMBERED_APPOINTMENTS_EVENT));
    return true;
  } catch { return false; }
}

export function rememberAppointment(token: string): boolean {
  if (!validToken(token)) return false;
  return writeRememberedAppointments([token, ...readRememberedAppointments().filter(saved => saved !== token)].slice(0, 20));
}

export function forgetAppointments(tokens: string[]) {
  const removed = new Set(tokens);
  if (!removed.size) return;
  writeRememberedAppointments(readRememberedAppointments().filter(token => !removed.has(token)));
}
