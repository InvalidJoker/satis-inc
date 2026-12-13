DROP TABLE `waste_reservation`;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_nuclear_plant` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`reactors` integer DEFAULT 0 NOT NULL,
	`clock` real DEFAULT 100 NOT NULL,
	`containers` integer DEFAULT 0 NOT NULL,
	`container_capacity` integer DEFAULT 24000 NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`settings` text DEFAULT '{}' NOT NULL,
	`pos_x` real,
	`pos_y` real,
	`map_x` real,
	`map_y` real,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_nuclear_plant`("id", "name", "reactors", "clock", "containers", "container_capacity", "location", "notes", "settings", "pos_x", "pos_y", "map_x", "map_y", "created_at") SELECT "id", "name", "reactors", "clock", "containers", "container_capacity", "location", "notes", "settings", "pos_x", "pos_y", "map_x", "map_y", "created_at" FROM `nuclear_plant`;--> statement-breakpoint
DROP TABLE `nuclear_plant`;--> statement-breakpoint
ALTER TABLE `__new_nuclear_plant` RENAME TO `nuclear_plant`;--> statement-breakpoint
PRAGMA foreign_keys=ON;