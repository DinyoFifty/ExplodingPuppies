ALTER TABLE `results` ADD `review` text;--> statement-breakpoint
ALTER TABLE `results` ADD `feedback` text;--> statement-breakpoint
ALTER TABLE `results` ADD `finished` integer;--> statement-breakpoint
CREATE INDEX `results_match` ON `results` (`match`);--> statement-breakpoint
CREATE INDEX `results_recent` ON `results` (`guest`,`finished`);