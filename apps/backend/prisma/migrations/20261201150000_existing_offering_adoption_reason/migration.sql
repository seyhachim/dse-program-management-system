-- #1396: record authorized reason; historical creation bindings remain NULL.
ALTER TABLE offering_governance."OfferingCurriculumBinding"
  ADD COLUMN "adoptionReason" TEXT,
  ADD CONSTRAINT "OfferingCurriculumBinding_adoption_reason_length"
    CHECK ("adoptionReason" IS NULL OR length(trim("adoptionReason")) BETWEEN 5 AND 500);
