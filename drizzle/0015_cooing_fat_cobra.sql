CREATE TABLE `rail_track` (
	`id` text PRIMARY KEY NOT NULL,
	`points` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `factory` ADD `footprint` text;--> statement-breakpoint
ALTER TABLE `nuclear_plant` ADD `footprint` text;--> statement-breakpoint
ALTER TABLE `power_plant` ADD `footprint` text;