import { sql } from "drizzle-orm";
import { PHONE_DIGITS_SQL } from "../lib/booking-phone";
import { integer, sqliteTable, text, index, uniqueIndex } from "drizzle-orm/sqlite-core";

export const workspace = sqliteTable("workspace", {
  id: text("id").primaryKey(),
  data: text("data").notNull(),
});

export const staff = sqliteTable("staff", {
  id: text("id").primaryKey(),
  data: text("data").notNull(),
});

export const services = sqliteTable("services", {
  id: text("id").primaryKey(),
  data: text("data").notNull(),
});

export const appointments = sqliteTable("appointments", {
  id: text("id").primaryKey(),
  staffId: text("staff_id").notNull().references(() => staff.id),
  serviceId: text("service_id").notNull().references(() => services.id),
  day: text("day").notNull(),
  start: integer("start").notNull(),
  end: integer("end").notNull(),
  status: text("status").notNull(),
  details: text("details").notNull(),
  requestKey: text("request_key"),
  fingerprint: text("fingerprint"),
  cancelToken: text("cancel_token"),
}, table => [
  index("appointments_upcoming_phone_idx").on(sql.raw(PHONE_DIGITS_SQL),table.day,table.start).where(sql.raw("status = 'confirmed'")),
  index("appointments_schedule_idx").on(table.day, table.staffId, table.start),
  uniqueIndex("appointments_request_key_idx").on(table.requestKey),
  uniqueIndex("appointments_cancel_token_idx").on(table.cancelToken),
]);

export const adminAccounts = sqliteTable("admin_accounts", {
  userId: text("user_id").primaryKey(),
  passwordHash: text("password_hash").notNull(),
  salt: text("salt").notNull(),
  scheme: text("scheme").notNull(),
});

export const adminSessions = sqliteTable("admin_sessions", {
  digest: text("digest").primaryKey(),
  userId: text("user_id").notNull().references(() => adminAccounts.userId, {onDelete: "cascade"}),
  expiresAt: integer("expires_at").notNull(),
}, table => [index("admin_sessions_expiry_idx").on(table.expiresAt)]);

export const adminAttempts = sqliteTable("admin_attempts", {
  userId: text("user_id").primaryKey(),
  windowStart: integer("window_start").notNull(),
  count: integer("count").notNull(),
});

export const publicBookingAttempts = sqliteTable("public_booking_attempts", {
  sourceKey: text("source_key").primaryKey(),
  expiresAt: integer("expires_at").notNull(),
  attempts: integer("attempts").notNull(),
}, table => [index("public_booking_attempts_expiry_idx").on(table.expiresAt)]);
