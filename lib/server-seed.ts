import type { Booking, Service, Settings, Staff } from "./booking-types";

import { site } from "@/src/config/site";

/** Only applied to a new test database. Never update admin-managed records here. */
export function createFendiDemo(): {settings: Settings; staff: Staff[]; services: Service[]; bookings: Booking[]} {
  const colors = ["mint", "pink", "lavender"] as const;
  const staff: Staff[] = site.artists.map((artist, index) => ({
    id: artist.id, name: artist.name, role: artist.specialty,
    color: colors[index % colors.length], active: true,
    weekly: artist.weekly, overrides: artist.overrides ?? {},
  }));
  const services: Service[] = site.services.map(({id, name, price, staffIds, minutes}) => ({
    id, name, price, staffIds, duration: minutes, active: true,
    category: id.includes("pedi") ? "Pedicures" : id.includes("extensions") || id === "nail-art" ? "Art & extensions" : "Manicures",
  }));
  return {
    settings: {name: site.name, timezone: site.timeZone, currency: site.currency},
    staff, services, bookings: [],
  };
}

export function createDemo(today: string): { settings: Settings; staff: Staff[]; services: Service[]; bookings: Booking[] } {
  const settings: Settings = { name: "Studio North", timezone: "America/New_York", currency: "USD" };
  const people = [
    { id: "maya", name: "Maya Chen", role: "Hair stylist", color: "lavender" },
    { id: "jordan", name: "Jordan Lee", role: "Colorist", color: "blue" },
    { id: "sofia", name: "Sofia Reyes", role: "Nail artist", color: "peach" },
  ] as const;
  const staff: Staff[] = people.map(person => ({
    ...person,
    active: true,
    weekly: Array.from({ length: 7 }, (_, day) => ({
      start: 9 * 60,
      end: (day === 0 || day === 6 ? 17 : 18) * 60,
    })),
    overrides: {},
  }));
  const services: Service[] = [
    { id: "cut-style", name: "Haircut & style", category: "Hair", duration: 60, price: 85, staffIds: ["maya", "jordan"], active: true },
    { id: "blowout", name: "Signature blowout", category: "Hair", duration: 45, price: 55, staffIds: ["maya", "jordan"], active: true },
    { id: "balayage", name: "Balayage", category: "Color", duration: 120, price: 210, staffIds: ["jordan"], active: true },
    { id: "color-gloss", name: "Color gloss", category: "Color", duration: 60, price: 95, staffIds: ["jordan"], active: true },
    { id: "gel-manicure", name: "Gel manicure", category: "Nails", duration: 60, price: 50, staffIds: ["sofia"], active: true },
    { id: "spa-pedicure", name: "Spa pedicure", category: "Nails", duration: 75, price: 70, staffIds: ["sofia"], active: true },
    { id: "hair-treatment", name: "Hydration treatment", category: "Hair", duration: 60, price: 75, staffIds: ["maya", "jordan"], active: true },
  ];
  const sessions = [
    { staffId: "maya", serviceId: "cut-style", start: 540 },
    { staffId: "jordan", serviceId: "balayage", start: 570 },
    { staffId: "sofia", serviceId: "gel-manicure", start: 600 },
    { staffId: "maya", serviceId: "blowout", start: 690 },
    { staffId: "sofia", serviceId: "spa-pedicure", start: 765 },
    { staffId: "jordan", serviceId: "color-gloss", start: 810 },
    { staffId: "maya", serviceId: "hair-treatment", start: 870 },
  ];
  const clients = [
    "Emma Wilson", "Olivia Brooks", "Ava Martinez", "James Miller",
    "Chloe Davis", "Ethan Park", "Grace Liu", "Ella Bennett",
    "Nora Wells", "Theo Green", "Mila Rogers", "Amelia Bell",
  ];
  const timesByOffset = [
    [1, 3, 4], [0, 2, 5, 6], [0, 1, 2, 4, 5], [0, 1, 2, 3, 4, 5, 6],
    [0, 2, 3, 5], [1, 3, 4, 6], [0, 4, 5],
  ];
  const bookings: Booking[] = [];
  for (const [dayIndex, sessionIndices] of timesByOffset.entries()) {
    const offset = dayIndex - 3;
    const date = new Date(today + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate() + offset);
    const dateKey = date.toISOString().slice(0, 10);
    for (const index of sessionIndices) {
      const session = sessions[index];
      const service = services.find(item => item.id === session.serviceId)!;
      const provider = staff.find(item => item.id === session.staffId)!;
      const start = session.start + (offset === 0 ? 0 : (dayIndex % 3) * 15);
      const clientName = clients[(index + clients.length + offset) % clients.length];
      bookings.push({
        id: `demo-${dateKey}-${index}`,
        date: dateKey,
        start,
        end: start + service.duration,
        staffId: provider.id,
        serviceId: service.id,
        serviceName: service.name,
        staffName: provider.name,
        price: service.price,
        clientName,
        email: clientName.toLowerCase().replace(" ", ".") + "@example.com",
        phone: "",
        notes: "",
        status: offset < 0 ? "completed" : "confirmed",
      });
    }
  }
  return { settings, staff, services, bookings };
}
