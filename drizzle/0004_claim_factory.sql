CREATE TABLE `claim_factory` (
	`claim_id` text NOT NULL,
	`factory_id` text NOT NULL,
	PRIMARY KEY(`claim_id`, `factory_id`),
	FOREIGN KEY (`claim_id`) REFERENCES `node_claim`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`factory_id`) REFERENCES `factory`(`id`) ON UPDATE no action ON DELETE cascade
);
