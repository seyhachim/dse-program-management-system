import { offeringsManifest } from "@dse-pms/shared-types";
import { Router } from "express";
import type { BackendPlugin } from "../../core/plugins/registry.ts";
import { createAttendanceRecheckRouter } from "./attendance-recheck-router.ts";
import { attendanceRecheckService } from "./attendance-recheck-service.ts";
import { attendanceService } from "./attendance-service.ts";
import { classDeliveryService } from "./class-delivery-service.ts";
import { classResponsibilityService } from "./class-responsibility-service.ts";
import { courseSectionPresenceService } from "./course-section-presence-service.ts";
import { curriculumBoundOfferingService } from "./curriculum-bound-service.ts";
import { createCurriculumBoundOfferingRouter } from "./curriculum-bound-router.ts";
import { portfolioTeachingEvidenceService } from "./portfolio-evidence-service.ts";
import { createRosterSyncRouter } from "./roster-sync-router.ts";
import { rosterSyncService } from "./roster-sync-service.ts";
import { createOfferingRouter } from "./router.ts";
import { createExamVariantWorkspaceRouter } from "./exam-variant-workspace-router.ts";
import { createOfferingActivitiesRouter } from "./offering-activities-router.ts";
import { offeringService } from "./service.ts";
import { studentAttendanceHistoryService } from "./student-attendance-history-service.ts";
import { studentScheduleImpactService } from "./student-schedule-impact-service.ts";
import { studentWeeklyNotesSourceService } from "./student-weekly-notes-source-service.ts";
import { createTeachingLeaveRouter } from "./teaching-leave-router.ts";
import { teachingLeaveService } from "./teaching-leave-service.ts";
import { createTeachingSessionDeliveryRouter } from "./teaching-session-delivery-router.ts";
import { createTeachingSessionReconciliationRouter } from "./teaching-session-reconciliation-router.ts";
import { teachingSessionDeliveryService } from "./teaching-session-delivery-service.ts";
import { createUnassignedTeachingRequestRouter } from "./unassigned-teaching-request-router.ts";
import { unassignedTeachingRequestService } from "./unassigned-teaching-request-service.ts";

export const offeringsService = {
  ...offeringService,
  ...courseSectionPresenceService,
  ...portfolioTeachingEvidenceService,
  attendance: attendanceService,
  attendanceRecheck: attendanceRecheckService,
  studentAttendanceHistory: studentAttendanceHistoryService,
  studentScheduleImpacts: studentScheduleImpactService,
  studentWeeklyNotes: studentWeeklyNotesSourceService,
  classResponsibilities: classResponsibilityService,
  classDelivery: classDeliveryService,
  teachingSessionDelivery: teachingSessionDeliveryService,
  teachingLeave: teachingLeaveService,
  unassignedTeachingRequests: unassignedTeachingRequestService,
  curriculumBound: curriculumBoundOfferingService,
  rosterSync: rosterSyncService,
};

export type OfferingsService = typeof offeringsService;

const router = Router();
// Static workflow routes must be mounted before the legacy /:id offering router
// so their more-specific paths retain their own validation and authorization.
router.use(createTeachingLeaveRouter());
router.use(createUnassignedTeachingRequestRouter());
router.use(createTeachingSessionReconciliationRouter());
router.use(createTeachingSessionDeliveryRouter());
router.use(createCurriculumBoundOfferingRouter());
router.use(createAttendanceRecheckRouter());
router.use(createRosterSyncRouter());
router.use(createOfferingActivitiesRouter());
router.use(createExamVariantWorkspaceRouter());
router.use(createOfferingRouter());

export const offeringsPlugin: BackendPlugin<OfferingsService> = {
  manifest: offeringsManifest,
  router,
  service: offeringsService,
};
