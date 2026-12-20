CREATE TABLE `public_booking_attempts` (
	`source_key` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`attempts` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `public_booking_attempts_expiry_idx` ON `public_booking_attempts` (`expires_at`);--> statement-breakpoint
CREATE INDEX `appointments_upcoming_phone_idx` ON `appointments` (replace(replace(replace(replace(replace(replace(json_extract(details, '$.phone'), '+', ''), ' ', ''), '(', ''), ')', ''), '.', ''), '-', ''),`day`,`start`) WHERE status = 'confirmed';
