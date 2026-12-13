CREATE TABLE `drone_port` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`x` real NOT NULL,
	`y` real NOT NULL,
	`entity_id` text,
	`target_id` text,
	`fuel` text DEFAULT 'battery' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`target_id`) REFERENCES `drone_port`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
ALTER TABLE `connection` ADD `drone_id` text REFERENCES drone_port(id);