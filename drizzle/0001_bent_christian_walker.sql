CREATE TABLE `app_setting` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `node_claim` (
	`id` text PRIMARY KEY NOT NULL,
	`node_id` text NOT NULL,
	`factory_id` text,
	`extractor` text NOT NULL,
	`clock` real DEFAULT 100 NOT NULL,
	`status` text DEFAULT 'planned' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`factory_id`) REFERENCES `factory`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `train_line` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`color` text DEFAULT '#f99d3b' NOT NULL,
	`trains` integer DEFAULT 1 NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `train_station` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`x` real NOT NULL,
	`y` real NOT NULL,
	`factory_id` text,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`factory_id`) REFERENCES `factory`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `train_stop` (
	`id` text PRIMARY KEY NOT NULL,
	`line_id` text NOT NULL,
	`station_id` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`cargo` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`line_id`) REFERENCES `train_line`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`station_id`) REFERENCES `train_station`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `factory` ADD `map_x` real;--> statement-breakpoint
ALTER TABLE `factory` ADD `map_y` real;--> statement-breakpoint
ALTER TABLE `nuclear_plant` ADD `settings` text DEFAULT '{}' NOT NULL;