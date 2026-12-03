-- Explanations are retrospective claims, not delivery, leave, or attendance.
CREATE TABLE "pms_attendance"."TeachingSessionReconciliationEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "occurrenceId" TEXT NOT NULL REFERENCES "pms_attendance"."TeachingSessionOccurrence"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "revision" INTEGER NOT NULL CHECK ("revision" >= 1),
  "action" TEXT NOT NULL CHECK ("action" IN ('SUBMIT','ACKNOWLEDGE','REQUEST_CHANGES','DISPUTE')),
  "category" TEXT NOT NULL CHECK ("category" IN ('HELD_ATTENDANCE_MISSING','CANCELLED_REPORTED','LEAVE_REPORTED','RESCHEDULED_REPORTED','HOLIDAY_REPORTED','ALTERNATIVE_ACTIVITY_REPORTED','OTHER','UNKNOWN')),
  "reason" TEXT NOT NULL CHECK (char_length(btrim("reason")) BETWEEN 1 AND 500),
  "actorId" TEXT NOT NULL REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "previousSnapshot" JSONB,
  "newSnapshot" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TeachingSessionReconciliationEvent_occurrence_revision_key" UNIQUE ("occurrenceId", "revision"),
  CONSTRAINT "TeachingSessionReconciliationEvent_previous_check" CHECK (
    ("revision" = 1 AND "previousSnapshot" IS NULL AND "action" = 'SUBMIT')
    OR ("revision" > 1 AND "previousSnapshot" IS NOT NULL)
  ),
  CONSTRAINT "TeachingSessionReconciliationEvent_snapshot_check" CHECK (
    jsonb_typeof("newSnapshot") = 'object'
    AND ("previousSnapshot" IS NULL OR jsonb_typeof("previousSnapshot") = 'object')
  )
);
CREATE INDEX "TeachingSessionReconciliationEvent_actor_idx"
  ON "pms_attendance"."TeachingSessionReconciliationEvent"("actorId", "createdAt");

CREATE FUNCTION "pms_attendance"."reject_teaching_reconciliation_mutation"()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'TeachingSessionReconciliationEvent is append-only';
END;
$$;
CREATE TRIGGER "TeachingSessionReconciliationEvent_reject_update"
BEFORE UPDATE OR DELETE ON "pms_attendance"."TeachingSessionReconciliationEvent"
FOR EACH ROW EXECUTE FUNCTION "pms_attendance"."reject_teaching_reconciliation_mutation"();

ALTER TABLE "pms_attendance"."TeachingSessionReconciliationEvent" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "pms_attendance"."TeachingSessionReconciliationEvent" FROM PUBLIC;
REVOKE ALL ON FUNCTION "pms_attendance"."reject_teaching_reconciliation_mutation"() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE pms_attendance."TeachingSessionReconciliationEvent" FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION pms_attendance.reject_teaching_reconciliation_mutation() FROM %I', api_role);
    END IF;
  END LOOP;
END;
$$;
