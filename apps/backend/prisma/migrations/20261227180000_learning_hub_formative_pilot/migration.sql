-- Additive formative-only pilot. No existing records or grading rules modified.
CREATE TABLE "LearningHubLesson" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "offeringId" TEXT NOT NULL REFERENCES "Offering"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "courseSpecId" TEXT NOT NULL,
  "weekId" TEXT NOT NULL,
  "version" INTEGER NOT NULL CHECK ("version" > 0),
  "content" JSONB NOT NULL CHECK (jsonb_typeof("content") = 'object'),
  "publishedById" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("courseSpecId","weekId") REFERENCES "CourseSpecWeek"("courseSpecId","id") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "learning_hub_lesson_version_key" ON "LearningHubLesson"("offeringId","courseSpecId","weekId","version");
CREATE INDEX "learning_hub_lesson_week_idx" ON "LearningHubLesson"("courseSpecId","weekId");
CREATE INDEX "learning_hub_lesson_publisher_idx" ON "LearningHubLesson"("publishedById");
CREATE TABLE "LearningHubReadiness" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "lessonId" TEXT NOT NULL REFERENCES "LearningHubLesson"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "enrollmentId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "answers" INTEGER[] NOT NULL CHECK (cardinality("answers") = 5 AND array_position("answers", NULL) IS NULL AND "answers" <@ ARRAY[0,1,2,3]),
  "score" INTEGER NOT NULL CHECK ("score" BETWEEN 0 AND 5),
  "note" TEXT NOT NULL CHECK (char_length("note") <= 1000),
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "learning_hub_readiness_student_key" ON "LearningHubReadiness"("lessonId","studentId");
CREATE INDEX "learning_hub_readiness_enrollment_idx" ON "LearningHubReadiness"("enrollmentId");
CREATE TABLE "LearningHubSubmission" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "lessonId" TEXT NOT NULL REFERENCES "LearningHubLesson"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "enrollmentId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "html" TEXT NOT NULL CHECK (char_length("html") <= 12000 AND char_length(btrim("html")) > 0),
  "css" TEXT NOT NULL CHECK (char_length("css") <= 12000),
  "js" TEXT NOT NULL CHECK (char_length("js") <= 12000),
  "reflection" TEXT NOT NULL CHECK (char_length(btrim("reflection")) BETWEEN 1 AND 2000),
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "learning_hub_submission_student_key" ON "LearningHubSubmission"("lessonId","studentId");
CREATE INDEX "learning_hub_submission_enrollment_idx" ON "LearningHubSubmission"("enrollmentId");
CREATE TABLE "LearningHubFeedback" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "submissionId" TEXT NOT NULL UNIQUE REFERENCES "LearningHubSubmission"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "actorId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "text" TEXT NOT NULL CHECK (char_length(btrim("text")) BETWEEN 1 AND 2000),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "learning_hub_feedback_actor_idx" ON "LearningHubFeedback"("actorId");

-- Verify exact binding and live enrollment at creation; preserve original
-- snapshot if an enrollment later moves or is corrected.
CREATE FUNCTION learning_hub_check_lesson() RETURNS trigger LANGUAGE plpgsql AS $$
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
  RETURN NEW;
END; $$;
CREATE TRIGGER learning_hub_lesson_scope BEFORE INSERT ON "LearningHubLesson"
FOR EACH ROW EXECUTE FUNCTION learning_hub_check_lesson();

CREATE FUNCTION learning_hub_check_enrollment() RETURNS trigger LANGUAGE plpgsql AS $$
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
      AND NOT EXISTS (SELECT 1 FROM "LearningHubLesson" newer
      WHERE newer."offeringId"=l."offeringId" AND newer."courseSpecId"=l."courseSpecId"
        AND newer."weekId"=l."weekId" AND newer.version>l.version)
    FOR SHARE OF o, spec, e, s;
  IF NOT FOUND THEN RAISE EXCEPTION 'Learning Hub enrollment or version is invalid'; END IF;
  IF TG_TABLE_NAME='LearningHubSubmission' AND NOT EXISTS (
    SELECT 1 FROM "LearningHubReadiness" r WHERE r."lessonId"=NEW."lessonId"
      AND r."studentId"=NEW."studentId" AND r."enrollmentId"=NEW."enrollmentId"
  ) THEN RAISE EXCEPTION 'Learning Hub readiness is required'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER learning_hub_readiness_scope BEFORE INSERT ON "LearningHubReadiness"
FOR EACH ROW EXECUTE FUNCTION learning_hub_check_enrollment();
CREATE TRIGGER learning_hub_submission_scope BEFORE INSERT ON "LearningHubSubmission"
FOR EACH ROW EXECUTE FUNCTION learning_hub_check_enrollment();

CREATE FUNCTION learning_hub_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Learning Hub published records are immutable'; END; $$;
CREATE TRIGGER learning_hub_lesson_immutable BEFORE UPDATE OR DELETE ON "LearningHubLesson" FOR EACH ROW EXECUTE FUNCTION learning_hub_immutable();
CREATE TRIGGER learning_hub_readiness_immutable BEFORE UPDATE OR DELETE ON "LearningHubReadiness" FOR EACH ROW EXECUTE FUNCTION learning_hub_immutable();
CREATE TRIGGER learning_hub_submission_immutable BEFORE UPDATE OR DELETE ON "LearningHubSubmission" FOR EACH ROW EXECUTE FUNCTION learning_hub_immutable();
CREATE TRIGGER learning_hub_feedback_immutable BEFORE UPDATE OR DELETE ON "LearningHubFeedback" FOR EACH ROW EXECUTE FUNCTION learning_hub_immutable();

-- Private backend-only data; no direct access via Supabase Data API roles.
DO $$
DECLARE table_name text; api_role text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['LearningHubLesson','LearningHubReadiness','LearningHubSubmission','LearningHubFeedback'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',table_name);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC',table_name);
    FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname=ANY(ARRAY['anon','authenticated','service_role']) LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I',table_name,api_role);
    END LOOP;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION learning_hub_check_lesson(), learning_hub_check_enrollment(), learning_hub_immutable() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname=ANY(ARRAY['anon','authenticated','service_role']) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION learning_hub_check_lesson(), learning_hub_check_enrollment(), learning_hub_immutable() FROM %I',api_role);
  END LOOP;
END $$;
