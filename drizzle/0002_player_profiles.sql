CREATE TABLE `player_profiles` (
	`guest` text PRIMARY KEY NOT NULL,
	`nickname` text NOT NULL,
	`avatar_id` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `room_dismissals` (
	`code` text NOT NULL,
	`guest` text NOT NULL,
	PRIMARY KEY(`code`, `guest`),
	FOREIGN KEY (`code`) REFERENCES `rooms`(`code`) ON UPDATE no action ON DELETE cascade
);
