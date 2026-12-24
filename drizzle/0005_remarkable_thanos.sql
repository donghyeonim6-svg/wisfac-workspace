-- //LIM_20261224 : 소유권 이전 요청 저장소 추가
CREATE TABLE `ownership_requests` (
	`workspace` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`sender` text NOT NULL,
	`recipient` text NOT NULL,
	`sender_version` integer NOT NULL,
	`recipient_version` integer NOT NULL,
	`recipient_epoch` integer NOT NULL,
	`expires` integer NOT NULL
);
