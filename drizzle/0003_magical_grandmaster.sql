CREATE TABLE `field_records` (
	`id` text PRIMARY KEY NOT NULL,
	`fingerprint` text NOT NULL,
	`source` text NOT NULL,
	`received` text NOT NULL,
	`raw` text NOT NULL,
	`details` text NOT NULL,
	`stage` text NOT NULL,
	`device` text NOT NULL,
	`author` text NOT NULL,
	`updated` text NOT NULL,
	`reviewer` text NOT NULL,
	`version` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `field_records_fingerprint_unique` ON `field_records` (`fingerprint`);--> statement-breakpoint
CREATE TABLE `record_feeds` (
	`source` text PRIMARY KEY NOT NULL,
	`folder` text NOT NULL,
	`digest` text NOT NULL,
	`scope` text NOT NULL,
	`changed` text NOT NULL,
	`actor` text NOT NULL,
	`last` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `record_trail` (
	`id` text PRIMARY KEY NOT NULL,
	`record` text NOT NULL,
	`at` text NOT NULL,
	`actor` text NOT NULL,
	`event` text NOT NULL
);
