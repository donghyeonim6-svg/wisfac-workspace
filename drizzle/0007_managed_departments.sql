-- //LIM_20261224 : 기본 부서를 최초 한 번만 등록하고 기존 권한과 담당자 명부의 연결 키를 보존
ALTER TABLE departments ADD COLUMN roster_key TEXT;
--> statement-breakpoint
INSERT OR IGNORE INTO departments(department, grants, version)
VALUES ('영업팀','{}',0),('R&D팀','{}',0),('SETUP팀','{}',0),('생산팀','{}',0),
       ('CS팀','{}',0),('SW팀','{}',0),('경영지원팀','{}',0);
--> statement-breakpoint
UPDATE departments SET roster_key=department;
