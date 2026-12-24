-- //LIM_20261224 : 서버가 다시 시작되어도 유지되는 첨부파일 저장소
CREATE TABLE file_objects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT NOT NULL,
  size INTEGER NOT NULL, parts INTEGER NOT NULL, created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE file_parts (
  id TEXT NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY(id,part)
);
