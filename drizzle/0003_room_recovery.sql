ALTER TABLE `rooms` ADD `expires_at` integer;--> statement-breakpoint
ALTER TABLE `rooms` ADD `checkpoint` text;--> statement-breakpoint
ALTER TABLE `rooms` ADD `presence` text;--> statement-breakpoint
ALTER TABLE `rooms` ADD `quarantined` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `rooms_expiry` ON `rooms` (`expires_at`);