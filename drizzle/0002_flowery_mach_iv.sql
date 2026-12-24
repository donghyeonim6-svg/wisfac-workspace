CREATE TABLE `employee_accounts` (
	`member` text PRIMARY KEY NOT NULL,
	`login` text NOT NULL,
	`employee_no` text NOT NULL,
	`position` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`reset_hash` text,
	`reset_until` integer,
	`epoch` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `employee_accounts_login_unique` ON `employee_accounts` (`login`);--> statement-breakpoint
CREATE UNIQUE INDEX `employee_accounts_employee_no_unique` ON `employee_accounts` (`employee_no`);--> statement-breakpoint
CREATE UNIQUE INDEX `employee_accounts_email_unique` ON `employee_accounts` (`email`);--> statement-breakpoint
CREATE TABLE `employee_sessions` (
	`digest` text PRIMARY KEY NOT NULL,
	`member` text NOT NULL,
	`epoch` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `account_history` (
	`id` text PRIMARY KEY NOT NULL,
	`at` text NOT NULL,
	`member` text NOT NULL,
	`event` text NOT NULL,
	`actor` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `login_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`hits` integer NOT NULL,
	`expires` integer NOT NULL
);
