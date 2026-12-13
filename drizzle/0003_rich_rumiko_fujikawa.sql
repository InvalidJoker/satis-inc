CREATE TABLE `power_plant` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`fuel` text NOT NULL,
	`generators` integer DEFAULT 1 NOT NULL,
	`clock` real DEFAULT 100 NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`settings` text DEFAULT '{}' NOT NULL,
	`created_at` integer NOT NULL
);
