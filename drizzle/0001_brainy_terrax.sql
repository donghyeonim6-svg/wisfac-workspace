CREATE TABLE `departments` (
	`department` text PRIMARY KEY NOT NULL,
	`grants` text NOT NULL,
	`version` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `permission_log` (
	`id` text PRIMARY KEY NOT NULL,
	`at` text NOT NULL,
	`actor` text NOT NULL,
	`target` text NOT NULL,
	`previous` text NOT NULL,
	`current` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `members` ADD `name` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `members` ADD `department` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `members` ADD `status` text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `members` ADD `grants` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `members` ADD `version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `members` ADD `changed` text DEFAULT '' NOT NULL;