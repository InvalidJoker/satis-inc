PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_claim_factory` (
	`claim_id` text NOT NULL,
	`factory_id` text NOT NULL,
	PRIMARY KEY(`claim_id`, `factory_id`),
	FOREIGN KEY (`claim_id`) REFERENCES `node_claim`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_claim_factory`("claim_id", "factory_id") SELECT "claim_id", "factory_id" FROM `claim_factory`;--> statement-breakpoint
DROP TABLE `claim_factory`;--> statement-breakpoint
ALTER TABLE `__new_claim_factory` RENAME TO `claim_factory`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE TABLE `__new_connection` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`target_id` text NOT NULL,
	`item` text NOT NULL,
	`rate` real NOT NULL,
	`transport` text DEFAULT 'belt' NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_connection`("id", "source_id", "target_id", "item", "rate", "transport") SELECT "id", "source_id", "target_id", "item", "rate", "transport" FROM `connection`;--> statement-breakpoint
DROP TABLE `connection`;--> statement-breakpoint
ALTER TABLE `__new_connection` RENAME TO `connection`;--> statement-breakpoint
ALTER TABLE `nuclear_plant` ADD `pos_x` real;--> statement-breakpoint
ALTER TABLE `nuclear_plant` ADD `pos_y` real;--> statement-breakpoint
ALTER TABLE `nuclear_plant` ADD `map_x` real;--> statement-breakpoint
ALTER TABLE `nuclear_plant` ADD `map_y` real;--> statement-breakpoint
ALTER TABLE `power_plant` ADD `pos_x` real;--> statement-breakpoint
ALTER TABLE `power_plant` ADD `pos_y` real;--> statement-breakpoint
ALTER TABLE `power_plant` ADD `map_x` real;--> statement-breakpoint
ALTER TABLE `power_plant` ADD `map_y` real;