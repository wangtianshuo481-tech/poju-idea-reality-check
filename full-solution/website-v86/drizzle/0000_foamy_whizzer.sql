CREATE TABLE `island_objects` (
	`owner` text NOT NULL,
	`generation` integer NOT NULL,
	`kind` text NOT NULL,
	`id` text NOT NULL,
	`self_id` text DEFAULT '' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`owner`, `generation`, `kind`, `id`)
);
--> statement-breakpoint
CREATE INDEX `island_scope_idx` ON `island_objects` (`owner`,`generation`,`kind`,`self_id`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `island_operations` (
	`owner` text NOT NULL,
	`generation` integer NOT NULL,
	`id` text NOT NULL,
	`request_hash` text NOT NULL,
	`data` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`owner`, `generation`, `id`)
);
--> statement-breakpoint
CREATE TABLE `island_owners` (
	`owner` text PRIMARY KEY NOT NULL,
	`generation` integer DEFAULT 1 NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`last_op` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `island_quota` (
	`owner` text NOT NULL,
	`day` text NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`owner`, `day`)
);
