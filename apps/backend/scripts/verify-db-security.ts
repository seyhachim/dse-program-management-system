import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const EXPECTED_PUBLIC_TABLES = [
  "User",
  "UserSecurityAuditEvent",
  "ProgrammeHeadAppointment",
  "LecturerProfile",
  "Role",
  "Programme",
  "ProgrammeFaq",
  "ProgrammeImportantDate",
  "ProgrammePublicProfile",
  "AcademicYear",
  "AcademicCalendar",
  "AcademicCalendarStudyYear",
  "AcademicCalendarPeriod",
  "AcademicCalendarEvent",
  "AcademicCalendarAuditAction",
  "Permission",
  "RolePermission",
  "UserRoleAssignment",
  "Student",
  "StudentProfile",
  "StudentPortfolioProfile",
  "StudentPortfolioEvidence",
  "StudentPortfolioEvidenceLink",
  "StudentPortfolioProfessionalLink",
  "StudentPortfolioSupervisorRelationship",
  "StudentPortfolioVerificationEvent",
  "StudentPortfolioEvidenceSoftSkill",
  "StudentCohort",
  "StudentCohortMembership",
  "StudentCohortSection",
  "StudentCohortSectionMembership",
  "StudentProgressionRecord",
  "QaCloAttainmentSnapshot",
  "StudentCompletionOutcome",
  "ProgrammeOutcomeIndicator",
  "ProgramLearningOutcome",
  "ProgramCompetency",
  "ProgramCompetencyPlo",
  "ProgrammeProfile",
  "ProgramPolicy",
  "ProgrammeCurriculum",
  "ProgrammeCompetencyFramework",
  "ProgrammeCompetencyFrameworkVersion",
  "ProgrammeCompetencyFrameworkCompetency",
  "ProgrammeCurriculumVersion",
  "ProgrammeCurriculumPathway",
  "ProgrammeCurriculumCourse",
  "ProgrammeCurriculumCourseCompetencyMapping",
  "ProgrammeCurriculumAuditAction",
  "ProgrammeGradingScale",
  "ProgrammeGradingScaleVersion",
  "ProgrammeGradingScaleGrade",
  "ProgrammeGradingScaleAuditAction",
  "ProgrammeCourseSpecDocumentTheme",
  "Course",
  "CourseSpec",
  "CourseSpecCourseInfo",
  "CourseSpecResponsibleLecturer",
  "CourseSpecRevisionRequest",
  "CourseSpecReviewAction",
  "CourseSpecPolicy",
  "CourseSpecTeachingLearning",
  "CourseSpecWeekProjectProgress",
  "CourseSpecSection",
  "CourseSpecClo",
  "CourseSpecCloTeachingMethod",
  "CourseSpecCloAssessmentMethod",
  "CourseSpecWeek",
  "CourseSpecAssessmentItem",
  "CourseSpecCriterionCloMapping",
  "CourseSpecMappingCell",
  "CourseSpecCompetencyEvidence",
  "CourseSpecCompetencyEvidenceClo",
  "CourseSpecResource",
  "CourseSpecStudentResponsibility",
  "CourseSpecDocumentTheme",
  "CourseSpecDocumentThemeAuditEvent",
  "Offering",
  "OfferingActivity",
  "OfferingActivityAuditEvent",
  "OfferingActivityParticipant",
  "OfferingActivityParticipantAudit",
  "DseNewsArticle",
  "DseNewsAuditEvent",
  "DseNewsMedia",
  "OfferingStudentSemesterNote",
  "OfferingStudentSemesterNoteRevision",
  "OfferingResultAccessPolicy",
  "OfferingMeeting",
  "OfferingMeetingLecturer",
  "OfferingCoLecturer",
  "Enrollment",
  "EnrollmentPlacementCorrection",
  "ClassResponsibilityAssignment",
  "ClassResponsibilityAuditEvent",
  "OfferingAssessmentDeadline",
  "AssessmentResult",
  "AssessmentResultCorrection",
  "AssessmentCriterionScore",
  "AssessmentGroup",
  "AssessmentGroupMember",
  "AssessmentGroupScore",
  "AssessmentGroupCriterionScore",
  "AssessmentIndividualComponent",
  "AssessmentIndividualCriterionScore",
  "AssessmentGroupScoreCorrection",
  "AssessmentIndividualComponentCorrection",
  "AssessmentGroupAuditEvent",
  "CourseAnnouncement",
  "CourseFeedback",
  "TeachingMethod",
  "AssessmentMethod",
  "ActiveLearningCluster",
  "ActiveLearningStrategy",
  "Rubric",
  "RubricLevel",
  "RubricCriterion",
  "RubricCell",
  "QaFramework",
  "QaCriterion",
  "QaRequirement",
  "QaQualityExpectation",
  "QaExpectedEvidence",
  "QaAssessmentCycle",
  "QaRequirementAssignment",
  "QaEvidence",
  "QaEvidenceMapping",
  "QaRequirementAssessment",
  "QaEvidenceAnalysis",
  "QaEvidenceAnalysisSource",
  "QaEvidenceAnalysisReview",
  "QaDocument",
  "QaDocumentChunk",
  "QaImprovementAction",
  "QaImprovementActionFollowUp",
  "QaSarSection",
  "QaSarSubmission",
  "QaSarReview",
  "QaSarRelease",
  "QaSarBookNarrativeSection",
  "QaSarBookSectionRevision",
  "QaSarBookSectionAssignment",
  "QaSarBookTerminology",
  "QaSarBookSectionEvidenceReference",
  "QaSarBookEvidencePresentation",
  "QaSarBookSectionReview",
  "QaSarBookRequirementRatingRevision",
  "QaSarBookCriterionRatingRevision",
  "QaSarBookPart3Association",
  "QaEvaluationScenario",
  "QaEvaluationScenarioEvidence",
  "QaEvaluationRun",
  "QaEvaluationRunEvidence",
  "QaEvaluationHumanRating",
  "ActionResearchProject",
  "ActionResearchCycle",
  "ActionResearchAssignment",
  "ActionResearchProtocol",
  "ActionResearchProtocolReview",
  "ActionResearchBaselineLock",
  "ActionResearchAuditEvent",
  "CopCommunity",
  "CopMembership",
  "CopDiscussion",
  "CopComment",
  "CopAction",
  "Opportunity",
  "OpportunityInterest",
  "OpportunityExperience",
  "OpportunityAuditEvent",
] as const;

const EXPECTED_ATTENDANCE_TABLES = [
  "AttendanceSession",
  "AttendanceRecord",
  "AttendancePermissionPending",
  "AttendanceCheckpoint",
  "LecturerArrivalConfirmation",
  "ClassSessionStatus",
  "TeachingSessionOccurrence",
  "TeachingSessionTiming",
  "TeachingSessionDelivery",
  "TeachingSessionDeliveryLecturer",
  "TeachingSessionDeliveryAuditEvent",
  "TeachingSessionReconciliationEvent",
  "TeachingLeaveRequest",
  "TeachingLeaveRequestOccurrence",
  "TeachingLeaveAuditEvent",
  "OfferingMeetingTeachingRequest",
  "OfferingMeetingTeachingRequestAuditEvent",
] as const;

const EXPECTED_TELEGRAM_SECURITY_TABLES = [
  "TelegramInitVerification",
  "TelegramIdentity",
  "TelegramAuditEvent",
  "TelegramNotificationPreference",
  "TelegramNotificationDelivery",
  "TelegramDestination",
  "TelegramDestinationRegistration",
  "TelegramDestinationDelivery",
] as const;

const EXPECTED_QA_SECURITY_TABLES = [
  "QaEvidenceSnapshot",
  "QaEvidenceExternalReference",
] as const;

const EXPECTED_CURRICULUM_ARTIFACT_TABLES = [
  "CourseSnapshot",
  "DeclaredTotals",
  "ImportSource",
] as const;

const EXPECTED_COURSE_SPEC_GOVERNANCE_TABLES = [
  "CourseSpecPeriodicReview",
] as const;

const EXPECTED_PUBLIC_ANALYTICS_TABLES = [
  "PublicQuestionEvent",
  "PublicQuestionSuggestion",
] as const;

const EXPECTED_STUDENT_HANDBOOK_TABLES = [
  "StudentHandbook",
  "StudentHandbookSection",
  "StudentHandbookBlock",
  "StudentHandbookAuditEvent",
] as const;

const EXPECTED_LECTURER_PORTFOLIO_TABLES = [
  "LecturerPortfolioItem",
  "LecturerPortfolioVerification",
] as const;

const EXPECTED_LECTURER_ANNUAL_TABLES = [
  "AnnualSubmission",
  "AnnualSubmissionReviewEvent",
  "AnnualTeachingReview",
  "AnnualTeachingReviewEvent",
  "AnnualEvidenceLink",
  "AnnualReportRelease",
  "AnnualReportingWindow",
  "AnnualReportingWindowEvent",
  "AnnualStaffReview",
  "AnnualStaffReviewEvent",
] as const;

const EXPECTED_EXAM_VARIANT_TABLES = [
  "ExamConfiguration",
  "ExamPaperVersion",
  "ExamOfferingPermission",
  "ExamPaperAssignment",
  "ExamAssignmentEvent",
  "ExamModerationSubmission",
  "ExamGradingFence",
  "ExamGradeRevision",
  "ExamAcademicDossier",
  "ExamSampleModeration",
] as const;

const FORBIDDEN_GRANTEES = new Set([
  "PUBLIC",
  "anon",
  "authenticated",
  "service_role",
]);

const PROTECTED_SCHEMAS = [
  "pms_attendance",
  "telegram_security",
  "qa_security",
  "curriculum_artifact",
  "course_spec_governance",
  "public_analytics",
  "student_handbook",
  "lecturer_portfolio",
  "lecturer_annual",
  "exam_variant",
] as const;

const ALL_VERIFIED_SCHEMAS = ["public", ...PROTECTED_SCHEMAS] as const;

type TableRow = {
  schema_name: string;
  table_name: string;
  rls_enabled: boolean;
};

type GrantRow = {
  schema_name: string;
  object_name: string;
  grantee: string;
  privilege_type: string;
};

type DefaultGrantRow = {
  schema_name: string;
  object_type: string;
  grantee: string;
  privilege_type: string;
};

function compareInventory(
  label: string,
  expected: readonly string[],
  actual: string[],
): string[] {
  const expectedSet = new Set(expected);
  const actualSet = new Set(actual);
  const errors: string[] = [];

  const missing = [...expectedSet].filter((name) => !actualSet.has(name)).sort();
  const unexpected = [...actualSet]
    .filter((name) => !expectedSet.has(name))
    .sort();

  if (missing.length > 0) {
    errors.push(`${label}: missing expected tables: ${missing.join(", ")}`);
  }

  if (unexpected.length > 0) {
    errors.push(`${label}: unclassified tables: ${unexpected.join(", ")}`);
  }

  return errors;
}

async function tablesForSchema(schemaName: string): Promise<TableRow[]> {
  return prisma.$queryRawUnsafe<TableRow[]>(
    `
      SELECT
        n.nspname::text AS schema_name,
        c.relname::text AS table_name,
        c.relrowsecurity AS rls_enabled
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1
        AND c.relkind IN ('r', 'p')
        AND c.relname <> '_prisma_migrations'
      ORDER BY c.relname
    `,
    schemaName,
  );
}

async function main(): Promise<void> {
  const errors: string[] = [];

  const [
    publicTables,
    attendanceTables,
    telegramSecurityTables,
    qaSecurityTables,
    curriculumArtifactTables,
    courseSpecGovernanceTables,
    publicAnalyticsTables,
    studentHandbookTables,
    lecturerPortfolioTables,
    lecturerAnnualTables,
    examVariantTables,
  ] = await Promise.all([
    tablesForSchema("public"),
    tablesForSchema("pms_attendance"),
    tablesForSchema("telegram_security"),
    tablesForSchema("qa_security"),
    tablesForSchema("curriculum_artifact"),
    tablesForSchema("course_spec_governance"),
    tablesForSchema("public_analytics"),
    tablesForSchema("student_handbook"),
    tablesForSchema("lecturer_portfolio"),
    tablesForSchema("lecturer_annual"),
    tablesForSchema("exam_variant"),
  ]);

  errors.push(
    ...compareInventory(
      "public schema",
      EXPECTED_PUBLIC_TABLES,
      publicTables.map((table) => table.table_name),
    ),
    ...compareInventory(
      "pms_attendance schema",
      EXPECTED_ATTENDANCE_TABLES,
      attendanceTables.map((table) => table.table_name),
    ),
    ...compareInventory(
      "telegram_security schema",
      EXPECTED_TELEGRAM_SECURITY_TABLES,
      telegramSecurityTables.map((table) => table.table_name),
    ),
    ...compareInventory(
      "qa_security schema",
      EXPECTED_QA_SECURITY_TABLES,
      qaSecurityTables.map((table) => table.table_name),
    ),
    ...compareInventory(
      "curriculum_artifact schema",
      EXPECTED_CURRICULUM_ARTIFACT_TABLES,
      curriculumArtifactTables.map((table) => table.table_name),
    ),
    ...compareInventory(
      "course_spec_governance schema",
      EXPECTED_COURSE_SPEC_GOVERNANCE_TABLES,
      courseSpecGovernanceTables.map((table) => table.table_name),
    ),
    ...compareInventory(
      "public_analytics schema",
      EXPECTED_PUBLIC_ANALYTICS_TABLES,
      publicAnalyticsTables.map((table) => table.table_name),
    ),
    ...compareInventory(
      "student_handbook schema",
      EXPECTED_STUDENT_HANDBOOK_TABLES,
      studentHandbookTables.map((table) => table.table_name),
    ),
    ...compareInventory(
      "lecturer_portfolio schema",
      EXPECTED_LECTURER_PORTFOLIO_TABLES,
      lecturerPortfolioTables.map((table) => table.table_name),
    ),
    ...compareInventory(
      "lecturer_annual schema",
      EXPECTED_LECTURER_ANNUAL_TABLES,
      lecturerAnnualTables.map((table) => table.table_name),
    ),
    ...compareInventory("exam_variant schema", EXPECTED_EXAM_VARIANT_TABLES, examVariantTables.map((table) => table.table_name)),
  );

  for (const table of [
    ...publicTables,
    ...attendanceTables,
    ...telegramSecurityTables,
    ...qaSecurityTables,
    ...curriculumArtifactTables,
    ...courseSpecGovernanceTables,
    ...publicAnalyticsTables,
    ...studentHandbookTables,
    ...lecturerPortfolioTables,
    ...lecturerAnnualTables,
    ...examVariantTables,
  ]) {
    if (!table.rls_enabled) {
      errors.push(`RLS disabled: ${table.schema_name}.${table.table_name}`);
    }
  }

  const schemaSql = ALL_VERIFIED_SCHEMAS.map((schema) => `'${schema}'`).join(", ");
  const protectedSchemaSql = PROTECTED_SCHEMAS.map((schema) => `'${schema}'`).join(", ");

  const tableGrants = await prisma.$queryRawUnsafe<GrantRow[]>(`
    SELECT
      n.nspname::text AS schema_name,
      c.relname::text AS object_name,
      CASE WHEN acl.grantee = 0 THEN 'PUBLIC' ELSE r.rolname::text END AS grantee,
      acl.privilege_type::text AS privilege_type
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN LATERAL aclexplode(
      COALESCE(c.relacl, acldefault('r', c.relowner))
    ) AS acl
    LEFT JOIN pg_roles r ON r.oid = acl.grantee
    WHERE n.nspname IN (${schemaSql})
      AND c.relkind IN ('r', 'p')
      AND c.relname <> '_prisma_migrations'
      AND (
        acl.grantee = 0
        OR r.rolname IN ('anon', 'authenticated', 'service_role')
      )
    ORDER BY n.nspname, c.relname, grantee, acl.privilege_type
  `);

  for (const grant of tableGrants) {
    if (FORBIDDEN_GRANTEES.has(grant.grantee)) {
      errors.push(
        `Forbidden table grant: ${grant.grantee} has ${grant.privilege_type} on ${grant.schema_name}.${grant.object_name}`,
      );
    }
  }

  const schemaGrants = await prisma.$queryRawUnsafe<GrantRow[]>(`
    SELECT
      n.nspname::text AS schema_name,
      n.nspname::text AS object_name,
      CASE WHEN acl.grantee = 0 THEN 'PUBLIC' ELSE r.rolname::text END AS grantee,
      acl.privilege_type::text AS privilege_type
    FROM pg_namespace n
    CROSS JOIN LATERAL aclexplode(
      COALESCE(n.nspacl, acldefault('n', n.nspowner))
    ) AS acl
    LEFT JOIN pg_roles r ON r.oid = acl.grantee
    WHERE n.nspname IN (${protectedSchemaSql})
      AND (
        acl.grantee = 0
        OR r.rolname IN ('anon', 'authenticated', 'service_role')
      )
    ORDER BY n.nspname, grantee, acl.privilege_type
  `);

  for (const grant of schemaGrants) {
    if (FORBIDDEN_GRANTEES.has(grant.grantee)) {
      errors.push(
        `Forbidden schema grant: ${grant.grantee} has ${grant.privilege_type} on ${grant.schema_name}`,
      );
    }
  }

  const defaultGrants = await prisma.$queryRawUnsafe<DefaultGrantRow[]>(`
    SELECT
      n.nspname::text AS schema_name,
      CASE d.defaclobjtype
        WHEN 'r' THEN 'table'
        WHEN 'S' THEN 'sequence'
        WHEN 'f' THEN 'function'
        ELSE d.defaclobjtype::text
      END AS object_type,
      CASE WHEN acl.grantee = 0 THEN 'PUBLIC' ELSE r.rolname::text END AS grantee,
      acl.privilege_type::text AS privilege_type
    FROM pg_default_acl d
    JOIN pg_namespace n ON n.oid = d.defaclnamespace
    JOIN pg_roles owner_role ON owner_role.oid = d.defaclrole
    CROSS JOIN LATERAL aclexplode(d.defaclacl) AS acl
    LEFT JOIN pg_roles r ON r.oid = acl.grantee
    WHERE n.nspname IN (${schemaSql})
      AND owner_role.rolname = current_user
      AND (
        acl.grantee = 0
        OR r.rolname IN ('anon', 'authenticated', 'service_role')
      )
    ORDER BY n.nspname, object_type, grantee, acl.privilege_type
  `);

  for (const grant of defaultGrants) {
    if (FORBIDDEN_GRANTEES.has(grant.grantee)) {
      errors.push(
        `Forbidden default grant: future ${grant.schema_name} ${grant.object_type}s grant ${grant.privilege_type} to ${grant.grantee}`,
      );
    }
  }

  const examFunctionGrants = await prisma.$queryRaw<GrantRow[]>`
    SELECT n.nspname::text AS schema_name, p.proname::text AS object_name,
      CASE WHEN acl.grantee = 0 THEN 'PUBLIC' ELSE r.rolname::text END AS grantee,
      acl.privilege_type::text AS privilege_type
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
    LEFT JOIN pg_roles r ON r.oid = acl.grantee
    WHERE n.nspname = 'exam_variant' AND (acl.grantee = 0 OR r.rolname IN ('anon','authenticated','service_role'))
  `;
  for (const grant of examFunctionGrants) {
    errors.push(`Forbidden exam function grant: ${grant.grantee} has ${grant.privilege_type} on ${grant.object_name}`);
  }

  if (errors.length > 0) {
    console.error("Database security verification failed:\n");
    for (const error of errors) {
      console.error(`- ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(
    `Database security verified: ${publicTables.length} public PMS tables, ${attendanceTables.length} attendance tables, ${telegramSecurityTables.length} Telegram security tables, ${qaSecurityTables.length} QA security tables, ${curriculumArtifactTables.length} curriculum artifact tables, ${courseSpecGovernanceTables.length} course-spec governance tables, ${publicAnalyticsTables.length} public-analytics tables, ${studentHandbookTables.length} student-handbook tables, ${lecturerPortfolioTables.length} lecturer-portfolio tables, ${lecturerAnnualTables.length} lecturer-annual tables, and ${examVariantTables.length} exam-variant tables are classified, RLS-protected, and not granted to Data API roles.`,
  );
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
