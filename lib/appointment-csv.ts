import type { Booking } from "./booking-types";

function clock(minutes: number) {
  return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
}

function csvField(value: string) {
  // Opening a CSV in a spreadsheet must keep customer-entered values as text.
  const text = /^[\s\uFEFF]*[=+@\-＝＋＠－]/u.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function appointmentCsv(bookings: Booking[], timezone: string) {
  const rows = [
    ["Booking ID", "Date", "Start", "End", "Time zone", "Status", "Staff", "Service", "Price", "Currency", "Customer", "Phone", "Email", "Notes"],
    ...bookings.map(b => [
      b.id, b.date, clock(b.start), clock(b.end), timezone, b.status, b.staffName, b.serviceName,
      String(b.price), b.currency ?? "USD", b.clientName, b.phone || "", b.email || "", b.notes || "",
    ]),
  ];
  return "\uFEFF" + rows.map(row => row.map(csvField).join(",")).join("\r\n") + "\r\n";
}
