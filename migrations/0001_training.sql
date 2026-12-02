CREATE TABLE `trainer_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`quiz_id` text NOT NULL,
	`started_at` integer NOT NULL,
	`completed_at` integer,
	`questions` text NOT NULL,
	`answers` text NOT NULL,
	`answered_count` integer DEFAULT 0 NOT NULL,
	`total` integer NOT NULL,
	`score` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `trainer_profiles`(`user_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `trainer_attempts_user_started` ON `trainer_attempts` (`user_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `trainer_profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`display_name` text NOT NULL,
	`display_name_folded` text NOT NULL,
	`email` text NOT NULL,
	`registered_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `trainer_reading` (
	`user_id` text NOT NULL,
	`lecture_id` text NOT NULL,
	`opened_at` integer NOT NULL,
	`completed_at` integer,
	PRIMARY KEY(`user_id`, `lecture_id`),
	FOREIGN KEY (`user_id`) REFERENCES `trainer_profiles`(`user_id`) ON UPDATE no action ON DELETE no action
);
