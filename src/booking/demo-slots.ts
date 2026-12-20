// No booking API or browser state. Shifts are local minutes, Sunday first.
import type { Artist, Service, Week } from "../config/site";
type Schedule = {
  timeZone: string;
  hours: Week;
  artists: readonly Pick<Artist, "id" | "weekly" | "overrides">[];
  service: Pick<Service, "minutes" | "staffIds">;
  artistId?: string;
};

export type DemoDay = { date: string; times: number[] };

/** Treat the date as a calendar label. Advancing UTC labels keeps the same
 * local day on both sides of a daylight-saving change. */
function localClock(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", hourCycle: "h23",
  }).formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(p => p.type === type)?.value);
  return {
    today: Date.UTC(read("year"), read("month") - 1, read("day")),
    minute: read("hour") * 60 + read("minute"),
  };
}

export function demoDays(
  { timeZone, hours, artists, service, artistId }: Schedule,
  now: Date,
): DemoDay[] {
  const { today, minute } = localClock(now, timeZone);
  const eligible = artists.filter(a => service.staffIds.includes(a.id) && (!artistId || a.id === artistId));
  return Array.from({ length: 14 }, (_, offset) => {
    const day = new Date(today + offset * 86_400_000);
    const date = day.toISOString().slice(0, 10);
    const weekday = day.getUTCDay();
    const open = hours[weekday];
    const times: number[] = [];
    if (!open || !(service.minutes > 0)) return { date, times };
    const first = Math.max(open.start, offset === 0 ? minute + 1 : 0);
    const last = Math.min(open.end, 1440) - service.minutes;
    const shifts = eligible.map(({ weekly, overrides }) =>
      overrides && date in overrides ? overrides[date] : weekly[weekday],
    );
    for (let start = Math.ceil(first / 30) * 30; start <= last; start += 30) {
      if (shifts.some(shift => shift && shift.start <= start && start + service.minutes <= shift.end)) {
        times.push(start);
      }
    }
    return { date, times };
  });
}

export function isAvailable(days: DemoDay[], date: string, time: number | null) {
  return time !== null && days.some(day => day.date === date && day.times.includes(time));
}
