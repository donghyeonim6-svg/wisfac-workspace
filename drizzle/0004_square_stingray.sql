CREATE TABLE `trade_docs` (
	`id` text PRIMARY KEY NOT NULL,
	`record` text NOT NULL,
	`category` text NOT NULL,
	`name` text NOT NULL,
	`format` text NOT NULL,
	`size` integer NOT NULL,
	`received` text NOT NULL,
	`subject` text NOT NULL
);
