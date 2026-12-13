CREATE TABLE `connection` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`target_id` text NOT NULL,
	`item` text NOT NULL,
	`rate` real NOT NULL,
	`transport` text DEFAULT 'belt' NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `factory`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`target_id`) REFERENCES `factory`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `factory` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`status` text DEFAULT 'planned' NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`power_mw` real DEFAULT 0 NOT NULL,
	`pos_x` real DEFAULT 0 NOT NULL,
	`pos_y` real DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `factory_item` (
	`id` text PRIMARY KEY NOT NULL,
	`factory_id` text NOT NULL,
	`direction` text NOT NULL,
	`item` text NOT NULL,
	`rate` real NOT NULL,
	FOREIGN KEY (`factory_id`) REFERENCES `factory`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `factory_link` (
	`id` text PRIMARY KEY NOT NULL,
	`factory_id` text NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`url` text NOT NULL,
	FOREIGN KEY (`factory_id`) REFERENCES `factory`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `nuclear_plant` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`fuel` text DEFAULT 'uranium' NOT NULL,
	`reactors` integer DEFAULT 1 NOT NULL,
	`clock` real DEFAULT 100 NOT NULL,
	`fuel_recipe` text DEFAULT 'standard' NOT NULL,
	`waste_target_id` text,
	`containers` integer DEFAULT 0 NOT NULL,
	`container_capacity` integer DEFAULT 24000 NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `waste_reservation` (
	`id` text PRIMARY KEY NOT NULL,
	`plant_id` text NOT NULL,
	`label` text NOT NULL,
	`rate` real NOT NULL,
	FOREIGN KEY (`plant_id`) REFERENCES `nuclear_plant`(`id`) ON UPDATE no action ON DELETE cascade
);
