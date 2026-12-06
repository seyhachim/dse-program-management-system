-- UC-R2A / #1400: dormant backend-only closure foundation.
-- No backfill, no changes to existing class statuses or calendar revisions.
-- Each row is an immutable revision; application workflow/authority is UC-R3/R4.
CREATE TABLE "pms_attendance"."UniversityClosure" (
  "closureId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL CHECK ("revision" >= 1),
  "previousRevision" INTEGER,
  "academicYearId" TEXT NOT NULL REFERENCES "public"."AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "title" TEXT NOT NULL CHECK (char_length(btrim("title")) BETWEEN 1 AND 200),
  "reason" TEXT NOT NULL CHECK (char_length(btrim("reason")) BETWEEN 1 AND 2000),
  "startsAt" TIMESTAMPTZ(3) NOT NULL,
  "endsAt" TIMESTAMPTZ(3) NOT NULL,
  "timezone" TEXT NOT NULL DEFAULT 'Asia/Phnom_Penh' CHECK ("timezone" = 'Asia/Phnom_Penh'),
  -- Empty array = programme-wide; otherwise explicit study years.
  "studyYears" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[]
    CHECK ("studyYears" <@ ARRAY[1,2,3,4,5,6] AND array_position("studyYears", NULL) IS NULL),
  "evidenceRef" TEXT CHECK ("evidenceRef" IS NULL OR char_length(btrim("evidenceRef")) BETWEEN 1 AND 2000),
  "status" TEXT NOT NULL CHECK ("status" IN ('DRAFT','SUBMITTED','APPROVED','REJECTED','REVOKED')),
  "createdById" TEXT NOT NULL REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "reviewedById" TEXT REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "reviewedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("closureId", "revision"),
  UNIQUE ("closureId", "revision", "academicYearId"),
  CONSTRAINT "UniversityClosure_previous_check" CHECK (
    ("revision" = 1 AND "previousRevision" IS NULL)
    OR ("revision" > 1 AND "previousRevision" IS NOT NULL AND "previousRevision" = "revision" - 1)
  ),
  FOREIGN KEY ("closureId","previousRevision","academicYearId")
    REFERENCES "pms_attendance"."UniversityClosure"("closureId","revision","academicYearId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "UniversityClosure_interval_check" CHECK ("endsAt" > "startsAt"),
  CONSTRAINT "UniversityClosure_review_check" CHECK (
    ("status" IN ('DRAFT','SUBMITTED') AND "reviewedById" IS NULL AND "reviewedAt" IS NULL)
    OR ("status" IN ('APPROVED','REJECTED','REVOKED') AND "reviewedById" IS NOT NULL AND "reviewedAt" IS NOT NULL)
  ),
  CONSTRAINT "UniversityClosure_evidence_check" CHECK ("status" <> 'APPROVED' OR "evidenceRef" IS NOT NULL)
);
CREATE INDEX "UniversityClosure_year_interval_idx" ON "pms_attendance"."UniversityClosure"("academicYearId","startsAt","endsAt");

-- Links are evidence of scope/overlap, not attendance or delivery decisions.
-- Later application service owns conflict detection and effective status.
CREATE TABLE "pms_attendance"."UniversityClosureOccurrence" (
  "closureId" TEXT NOT NULL,
  "closureRevision" INTEGER NOT NULL,
  "occurrenceId" TEXT NOT NULL REFERENCES "pms_attendance"."TeachingSessionOccurrence"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "affectedMinutes" INTEGER NOT NULL CHECK ("affectedMinutes" > 0),
  "createdById" TEXT NOT NULL REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("closureId","closureRevision","occurrenceId"),
  FOREIGN KEY ("closureId","closureRevision") REFERENCES "pms_attendance"."UniversityClosure"("closureId","revision") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "UniversityClosureOccurrence_occurrence_idx" ON "pms_attendance"."UniversityClosureOccurrence"("occurrenceId");

CREATE FUNCTION "pms_attendance"."validate_university_closure_occurrence"()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  closure_row "pms_attendance"."UniversityClosure"%ROWTYPE;
  target RECORD;
  start_at timestamptz;
  end_at timestamptz;
  minutes integer;
BEGIN
  SELECT * INTO closure_row FROM "pms_attendance"."UniversityClosure"
  WHERE "closureId" = NEW."closureId" AND "revision" = NEW."closureRevision";
  IF NOT FOUND OR closure_row.status <> 'APPROVED' THEN
    RAISE EXCEPTION 'Closure occurrence requires an approved revision';
  END IF;
  SELECT occ."sessionDate", occ."scheduledStartTime", occ."scheduledEndTime",
    o."programmeYear", c."programmeId", cal."academicYearId", ay."programmeId" AS "yearProgrammeId"
  INTO target
  FROM "pms_attendance"."TeachingSessionOccurrence" occ
  JOIN "public"."Offering" o ON o.id = occ."offeringId"
  JOIN "public"."Course" c ON c.id = o."courseId"
  JOIN "public"."AcademicCalendarPeriod" period ON period.id = o."academicCalendarPeriodId"
  JOIN "public"."AcademicCalendar" cal ON cal.id = period."calendarId"
  JOIN "public"."AcademicYear" ay ON ay.id = closure_row."academicYearId"
  WHERE occ.id = NEW."occurrenceId";
  IF NOT FOUND OR target."academicYearId" IS DISTINCT FROM closure_row."academicYearId"
    OR target."programmeId" IS DISTINCT FROM target."yearProgrammeId"
    OR (cardinality(closure_row."studyYears") > 0 AND
      (target."programmeYear" IS NULL OR NOT (target."programmeYear" = ANY(closure_row."studyYears")))) THEN
    RAISE EXCEPTION 'Closure occurrence outside academic year/programme/study-year scope';
  END IF;
  -- Exact occurrence snapshot, half-open intervals; overnight/invalid meetings fail closed.
  start_at := (target."sessionDate" + target."scheduledStartTime"::time) AT TIME ZONE closure_row.timezone;
  end_at := (target."sessionDate" + target."scheduledEndTime"::time) AT TIME ZONE closure_row.timezone;
  IF end_at <= start_at THEN RAISE EXCEPTION 'Invalid occurrence interval'; END IF;
  minutes := floor(extract(epoch FROM (least(end_at, closure_row."endsAt") - greatest(start_at, closure_row."startsAt"))) / 60)::integer;
  IF minutes <= 0 OR NEW."affectedMinutes" <> minutes THEN
    RAISE EXCEPTION 'Closure occurrence overlap minutes mismatch';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "UniversityClosureOccurrence_validate_insert"
BEFORE INSERT ON "pms_attendance"."UniversityClosureOccurrence"
FOR EACH ROW EXECUTE FUNCTION "pms_attendance"."validate_university_closure_occurrence"();

CREATE TABLE "pms_attendance"."UniversityClosureAuditEvent" (
  "id" TEXT PRIMARY KEY,
  "closureId" TEXT NOT NULL,
  "closureRevision" INTEGER NOT NULL,
  "action" TEXT NOT NULL CHECK ("action" IN ('CREATE','SUBMIT','APPROVE','REJECT','REVISE','REVOKE','LINK','CONFLICT_REVIEW')),
  "actorId" TEXT NOT NULL REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "reason" TEXT NOT NULL CHECK (char_length(btrim("reason")) BETWEEN 1 AND 2000),
  "previousSnapshot" JSONB CHECK ("previousSnapshot" IS NULL OR jsonb_typeof("previousSnapshot") = 'object'),
  "newSnapshot" JSONB NOT NULL CHECK (jsonb_typeof("newSnapshot") = 'object'),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("closureId","closureRevision") REFERENCES "pms_attendance"."UniversityClosure"("closureId","revision") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX "UniversityClosureAuditEvent_revision_idx" ON "pms_attendance"."UniversityClosureAuditEvent"("closureId","closureRevision","createdAt");

CREATE FUNCTION "pms_attendance"."reject_university_closure_mutation"()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'University closure history is append-only';
END;
$$;

DO $$
DECLARE table_name text; api_role text; function_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['UniversityClosure','UniversityClosureOccurrence','UniversityClosureAuditEvent'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON pms_attendance.%I FOR EACH ROW EXECUTE FUNCTION pms_attendance.reject_university_closure_mutation()', table_name || '_immutable', table_name);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON pms_attendance.%I FOR EACH STATEMENT EXECUTE FUNCTION pms_attendance.reject_university_closure_mutation()', table_name || '_no_truncate', table_name);
    EXECUTE format('ALTER TABLE pms_attendance.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON TABLE pms_attendance.%I FROM PUBLIC', table_name);
    FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
        EXECUTE format('REVOKE ALL ON TABLE pms_attendance.%I FROM %I', table_name, api_role);
      END IF;
    END LOOP;
  END LOOP;
  FOREACH function_name IN ARRAY ARRAY['reject_university_closure_mutation','validate_university_closure_occurrence'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION pms_attendance.%I() FROM PUBLIC', function_name);
    FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION pms_attendance.%I() FROM %I', function_name, api_role);
      END IF;
    END LOOP;
  END LOOP;
END;
$$;
