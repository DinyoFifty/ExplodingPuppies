CREATE TABLE `results` (
	`guest` text NOT NULL,
	`match` text NOT NULL,
	`win` integer NOT NULL,
	`score` integer NOT NULL,
	`draws` integer NOT NULL,
	`blasts` integer NOT NULL,
	`tricks` integer NOT NULL,
	PRIMARY KEY(`guest`, `match`)
);
--> statement-breakpoint
CREATE TABLE `rooms` (
	`code` text PRIMARY KEY NOT NULL,
	`stamp` text NOT NULL,
	`data` text NOT NULL,
	`touched` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `rooms_touch` ON `rooms` (`touched`);