/** Shared API contract. Dates are YYYY-MM-DD in the business timezone. Times are minutes from midnight. */
export type StaffColor = "lavender" | "blue" | "peach" | "mint" | "pink" | "yellow";
export type Hours = { start: number; end: number };
export type WeeklyHours = (Hours | null)[]; // Sunday is index 0.
export type Staff = { id: string; name: string; role: string; color: StaffColor; active: boolean; weekly: WeeklyHours; overrides: Record<string, Hours | null>; phone?: string; showPhone?: boolean };
export type Service = { id: string; name: string; category: string; duration: number; price: number; staffIds: string[]; active: boolean }; // price in dollars.
export const DEFAULT_PUBLIC_BOOKING_LIMIT = 3;
export type Settings = { name: string; timezone: string; currency: string; publicBookingLimit?: number; logoUrl?: string };
export type BookingStatus = "confirmed" | "completed" | "cancelled";
export type Booking = { id: string; date: string; start: number; end: number; staffId: string; serviceId: string; serviceIds?: string[]; serviceName: string; serviceNames?: string[]; staffName: string; price: number; currency?: string; clientName: string; email: string; phone: string; notes: string; status: BookingStatus };
export type Bootstrap = { preview?: boolean; settings: Settings; staff: Staff[]; services: Service[]; isAdmin: boolean; today: string; identity?: { name: string; email: string } };
export type NewBooking = { date: string; start: number; staffId: string; serviceId: string; serviceIds?: string[]; clientName: string; email?: string; phone: string; notes?: string; expectedPrice?: number; expectedDuration?: number; expectedCurrency?: string };
export type Slot = { start: number; staffId: string };
/**
 * GET /api/bootstrap -> Bootstrap; signed-in admin also sees inactive staff/services.
 * GET /api/bookings?from=YYYY-MM-DD&to=YYYY-MM-DD -> {bookings: Booking[]} admin only, inclusive.
 * GET /api/slots?date=YYYY-MM-DD&serviceIds=id1,id2 -> {slots: Slot[]} for staff who offer every service. serviceId remains supported.
 * POST /api/bookings body NewBooking -> {booking: Booking, cancelToken?: string} (public + admin); errors {error: string}.
 * POST /api/cancellations/lookup body {token} -> limited appointment details (public).
 * POST /api/cancellations/confirm body {token} -> {cancelled: true} (public, future confirmed appointments only).
 * PATCH /api/bookings/:id body {status: BookingStatus, expectedStatus?: BookingStatus} -> {booking: Booking} (admin).
 * POST /api/staff body Omit<Staff,"id"> -> {staff: Staff}; PUT /api/staff/:id body Omit<Staff,"id"> or Staff.
 * POST /api/services body Omit<Service,"id"> -> {service: Service}; PUT /api/services/:id same.
 * PATCH /api/settings body Partial<Settings> -> {settings: Settings}. logoUrl is read-only.
 * GET/HEAD /api/branding/logo reads image bytes. Admin PUT stores raw PNG or JPEG. Admin DELETE removes it.
 * GET /api/slots only includes future bookable times. Public API omits clients' appointment details.
 */
