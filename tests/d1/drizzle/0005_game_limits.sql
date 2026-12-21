CREATE TABLE `game_limits` (
	`subject` text PRIMARY KEY NOT NULL,
	`bucket` integer NOT NULL,
	`hits` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `game_limits_bucket` ON `game_limits` (`bucket`);--> statement-breakpoint
ALTER TABLE `rooms` ADD `version` integer DEFAULT 1 NOT NULL;