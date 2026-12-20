ALTER TABLE `appointments` ADD `cancel_token` text;--> statement-breakpoint
CREATE UNIQUE INDEX `appointments_cancel_token_idx` ON `appointments` (`cancel_token`);