PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_node_claim` (
	`id` text PRIMARY KEY NOT NULL,
	`node_id` text NOT NULL,
	`extractor` text NOT NULL,
	`clock` real DEFAULT 100 NOT NULL,
	`status` text DEFAULT 'planned' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_node_claim`("id", "node_id", "extractor", "clock", "status", "note", "created_at") SELECT "id", "node_id", "extractor", "clock", "status", "note", "created_at" FROM `node_claim`;--> statement-breakpoint
DROP TABLE `node_claim`;--> statement-breakpoint
ALTER TABLE `__new_node_claim` RENAME TO `node_claim`;--> statement-breakpoint
PRAGMA foreign_keys=ON;