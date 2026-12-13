CREATE TABLE `train_cargo` (
	`id` text PRIMARY KEY NOT NULL,
	`stop_id` text NOT NULL,
	`item` text NOT NULL,
	`rate` real NOT NULL,
	FOREIGN KEY (`stop_id`) REFERENCES `train_stop`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `train_line` ADD `freight_cars` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `train_line` ADD `fluid_cars` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `train_line` ADD `trip_minutes` real;--> statement-breakpoint
ALTER TABLE `train_stop` DROP COLUMN `cargo`;