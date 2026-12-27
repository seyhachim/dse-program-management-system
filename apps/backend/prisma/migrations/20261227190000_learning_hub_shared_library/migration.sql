-- Additive B.1 migration; existing published records are not rewritten.
CREATE TABLE "LearningHubLibraryVersion" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "courseId" TEXT NOT NULL REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "courseSpecId" TEXT NOT NULL,
  "weekId" TEXT NOT NULL,
  "version" INTEGER NOT NULL CHECK ("version" > 0),
  "content" JSONB NOT NULL CHECK (jsonb_typeof("content") = 'object'),
  "createdById" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("courseSpecId","weekId") REFERENCES "CourseSpecWeek"("courseSpecId","id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "learning_hub_library_version_key" ON "LearningHubLibraryVersion"("courseId","courseSpecId","weekId","version");
CREATE INDEX "learning_hub_library_week_idx" ON "LearningHubLibraryVersion"("courseSpecId","weekId");
CREATE INDEX "learning_hub_library_author_idx" ON "LearningHubLibraryVersion"("createdById");
ALTER TABLE "LearningHubLesson"
  ADD COLUMN "libraryVersionId" TEXT REFERENCES "LearningHubLibraryVersion"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD COLUMN "opensAt" TIMESTAMP(3),
  ADD COLUMN "readinessDueAt" TIMESTAMP(3),
  ADD COLUMN "practiceDueAt" TIMESTAMP(3),
  ADD CONSTRAINT learning_hub_publication_schedule CHECK (
    ("libraryVersionId" IS NULL AND "opensAt" IS NULL AND "readinessDueAt" IS NULL AND "practiceDueAt" IS NULL)
    OR ("libraryVersionId" IS NOT NULL AND "opensAt" IS NOT NULL AND "readinessDueAt" IS NOT NULL AND "practiceDueAt" IS NOT NULL
      AND "opensAt" < "readinessDueAt" AND "readinessDueAt" < "practiceDueAt")
  );
CREATE INDEX "learning_hub_lesson_library_idx" ON "LearningHubLesson"("libraryVersionId");
CREATE FUNCTION learning_hub_check_library() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "Course" c JOIN "CourseSpec" spec ON spec."courseId"=c.id
    WHERE c.id=NEW."courseId" AND c.code='WEF201' AND spec.id=NEW."courseSpecId"
      AND spec."reviewStatus"='Approved' FOR SHARE OF c,spec;
  IF NOT FOUND THEN RAISE EXCEPTION 'Learning Hub library requires an approved WEF201 specification'; END IF;
  IF NEW.version <> COALESCE((SELECT max(v.version) FROM "LearningHubLibraryVersion" v
      WHERE v."courseId"=NEW."courseId" AND v."courseSpecId"=NEW."courseSpecId" AND v."weekId"=NEW."weekId"),0)+1
  THEN RAISE EXCEPTION 'Learning Hub library version is stale'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER learning_hub_library_scope BEFORE INSERT ON "LearningHubLibraryVersion"
FOR EACH ROW EXECUTE FUNCTION learning_hub_check_library();
CREATE TRIGGER learning_hub_library_immutable BEFORE UPDATE OR DELETE ON "LearningHubLibraryVersion"
FOR EACH ROW EXECUTE FUNCTION learning_hub_immutable();
CREATE OR REPLACE FUNCTION learning_hub_check_lesson() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "Offering" o JOIN "Course" c ON c.id=o."courseId"
    JOIN "CourseSpec" spec ON spec.id=o."courseSpecId"
    WHERE o.id=NEW."offeringId" AND c.code='WEF201'
      AND o.status='Active' AND spec."reviewStatus"='Approved'
      AND spec.id=NEW."courseSpecId" AND spec."courseId"=o."courseId"
    FOR SHARE OF o, spec;
  IF NOT FOUND THEN RAISE EXCEPTION 'Learning Hub lesson requires exact active approved offering'; END IF;
  IF NEW.version <> COALESCE((SELECT max(l.version) FROM "LearningHubLesson" l
      WHERE l."offeringId"=NEW."offeringId" AND l."courseSpecId"=NEW."courseSpecId" AND l."weekId"=NEW."weekId"),0)+1
  THEN RAISE EXCEPTION 'Learning Hub lesson version is stale'; END IF;
  IF NEW."libraryVersionId" IS NULL OR NOT EXISTS (
    SELECT 1 FROM "LearningHubLibraryVersion" v JOIN "Offering" o ON o.id=NEW."offeringId"
    WHERE v.id=NEW."libraryVersionId" AND v."courseId"=o."courseId" AND v.content=NEW.content
  ) THEN RAISE EXCEPTION 'Learning Hub publication requires exact shared content version'; END IF;
  IF EXISTS (SELECT 1 FROM "LearningHubLesson" prior
      WHERE prior."offeringId"=NEW."offeringId" AND prior."courseSpecId"=NEW."courseSpecId"
      AND prior."weekId"=NEW."weekId" AND prior."practiceDueAt">NEW."opensAt")
  THEN RAISE EXCEPTION 'Learning Hub publication windows may not overlap'; END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION learning_hub_check_enrollment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "LearningHubLesson" l
    JOIN "Offering" o ON o.id=l."offeringId" AND o."courseSpecId"=l."courseSpecId"
    JOIN "CourseSpec" spec ON spec.id=o."courseSpecId"
    JOIN "Enrollment" e ON e."offeringId"=o.id
    JOIN "Student" s ON s.id=e."studentId"
    WHERE l.id=NEW."lessonId" AND e.id=NEW."enrollmentId"
      AND e."studentId"=NEW."studentId" AND s.status='Active'
      AND s."userId" IS NOT NULL AND s.email IS NOT NULL
      AND o.status='Active' AND spec."reviewStatus"='Approved'
      AND (l."opensAt" IS NULL OR l."opensAt" <= (clock_timestamp() AT TIME ZONE 'UTC'))
      AND (TG_TABLE_NAME <> 'LearningHubReadiness' OR l."readinessDueAt" IS NULL OR l."readinessDueAt" > (clock_timestamp() AT TIME ZONE 'UTC'))
      AND (TG_TABLE_NAME <> 'LearningHubSubmission' OR l."practiceDueAt" IS NULL OR l."practiceDueAt" > (clock_timestamp() AT TIME ZONE 'UTC'))
      AND NOT EXISTS (SELECT 1 FROM "LearningHubLesson" newer
      WHERE newer."offeringId"=l."offeringId" AND newer."courseSpecId"=l."courseSpecId"
        AND newer."weekId"=l."weekId" AND newer.version>l.version AND (newer."opensAt" IS NULL OR newer."opensAt" <= (clock_timestamp() AT TIME ZONE 'UTC')))
    FOR SHARE OF o, spec, e, s;
  IF NOT FOUND THEN RAISE EXCEPTION 'Learning Hub enrollment or version is invalid'; END IF;
  IF TG_TABLE_NAME='LearningHubSubmission' AND NOT EXISTS (
    SELECT 1 FROM "LearningHubReadiness" r WHERE r."lessonId"=NEW."lessonId"
      AND r."studentId"=NEW."studentId" AND r."enrollmentId"=NEW."enrollmentId"
  ) THEN RAISE EXCEPTION 'Learning Hub readiness is required'; END IF;
  RETURN NEW;
END; $$;

ALTER TABLE "LearningHubLibraryVersion" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "LearningHubLibraryVersion" FROM PUBLIC;
REVOKE ALL ON FUNCTION learning_hub_check_library() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname=ANY(ARRAY['anon','authenticated','service_role']) LOOP
    EXECUTE format('REVOKE ALL ON TABLE public."LearningHubLibraryVersion" FROM %I',api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION learning_hub_check_library() FROM %I',api_role);
  END LOOP;
END $$;
