import { Router } from "express";
import {
  CorrectFinalizedAssessmentResultInput,
  CourseFeedbackInput,
  FinalizeAssessmentResultsInput,
  PublishAnnouncementInput,
  PublishAssessmentResultsInput,
  SaveAssessmentCriterionScoresInput,
  SaveAssessmentResultInput,
  ImportAssessmentDraftsInput,
  SaveAssessmentGroupsInput,
  SaveAssessmentGroupScoreInput,
  SaveAssessmentSourceCriterionScoresInput,
  SaveAssessmentIndividualComponentInput,
  CorrectAssessmentGroupScoreInput,
  CorrectAssessmentIndividualComponentInput,
  SetAssessmentDeadlineInput,
  SetOfferingResultAccessPolicyInput,
} from "@dse-pms/shared-types";
import { requireAuth } from "../../core/auth/middleware.ts";
import { PROGRAMME_WIDE_ROLES, type Role } from "../../core/auth/token.ts";
import { requirePermission } from "../../core/permissions/index.ts";
import { registry } from "../../core/plugins/registry.ts";
import { resultCorrectionsService } from "./result-corrections.ts";
import { groupAssessmentService } from "./group-assessment-results.ts";
import { resultsLifecycleService } from "./results-lifecycle.ts";
import {
  applyProvisionalResultAccessPolicy,
  getOfferingResultAccessPolicy,
  setOfferingResultAccessPolicy,
} from "./result-access-policy.ts";
import {
  PortalAccessError,
  PortalConflictError,
  PortalNotFoundError,
  studentPortalService,
} from "./service.ts";

interface TelegramNotificationsContract {
  notifications: {
    deliverAnnouncement(input: {
      announcementId: string;
      offeringId: string;
      title: string;
      body: string;
    }): Promise<void>;
  };
}

function programmeWide(roles: Role[]): boolean {
  return roles.some((role) => PROGRAMME_WIDE_ROLES.includes(role));
}

function handleError(error: unknown, res: import("express").Response) {
  if (error instanceof PortalNotFoundError) return res.status(404).json({ error: error.message });
  if (error instanceof PortalConflictError) return res.status(409).json({ error: error.message });
  if (error instanceof PortalAccessError) return res.status(403).json({ error: error.message });
  console.error("Student portal request failed", error);
  return res.status(500).json({ error: "Could not complete the portal request" });
}

export function createStudentPortalRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/home", requirePermission("student-portal:read"), async (req, res) => {
    try { res.json(await studentPortalService.home(req.user!.id)); } catch (error) { handleError(error, res); }
  });
  router.get("/academic-calendar", requirePermission("student-portal:read"), async (req, res) => {
    try { res.json(await studentPortalService.academicCalendar(req.user!.id)); } catch (error) { handleError(error, res); }
  });
  router.get("/courses", requirePermission("student-portal:read"), async (req, res) => {
    try { res.json(await studentPortalService.courses(req.user!.id)); } catch (error) { handleError(error, res); }
  });
  router.get("/assessments", requirePermission("student-portal:read"), async (req, res) => {
    try { res.json(await studentPortalService.assessments(req.user!.id)); } catch (error) { handleError(error, res); }
  });
  router.get("/courses/:offeringId", requirePermission("student-portal:read"), async (req, res) => {
    try {
      const offeringId = req.params.offeringId!;
      const detail = await studentPortalService.course(req.user!.id, offeringId);
      res.json(await applyProvisionalResultAccessPolicy(offeringId, detail));
    } catch (error) { handleError(error, res); }
  });
  router.get("/announcements", requirePermission("student-portal:read"), async (req, res) => {
    try { res.json(await studentPortalService.announcements(req.user!.id)); } catch (error) { handleError(error, res); }
  });
  router.get("/courses/:offeringId/document", requirePermission("student-portal:read"), async (req, res) => {
    try { res.json(await studentPortalService.courseDocument(req.user!.id, req.params.offeringId!)); } catch (error) { handleError(error, res); }
  });
  router.post("/courses/:offeringId/feedback", requirePermission("student-portal:feedback"), async (req, res) => {
    const parsed = CourseFeedbackInput.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid feedback", details: parsed.error.flatten() });
    try { res.status(201).json(await studentPortalService.submitFeedback(req.user!.id, req.params.offeringId!, parsed.data)); } catch (error) { handleError(error, res); }
  });

  router.get("/manage/offerings", requirePermission("courses:write"), async (req, res) => {
    try { res.json(await studentPortalService.deliveryOfferings(req.user!.id, programmeWide(req.user!.roles))); } catch (error) { handleError(error, res); }
  });
  router.get("/manage/offerings/:offeringId/result-access", requirePermission("courses:write"), async (req, res) => {
    try {
      res.json(await getOfferingResultAccessPolicy(
        req.params.offeringId!,
        req.user!.id,
        programmeWide(req.user!.roles),
      ));
    } catch (error) { handleError(error, res); }
  });
  router.put("/manage/offerings/:offeringId/result-access", requirePermission("courses:write"), async (req, res) => {
    const parsed = SetOfferingResultAccessPolicyInput.safeParse(req.body);
    if (!parsed.success) {
      return void res.status(400).json({ error: "Invalid result access policy", details: parsed.error.flatten() });
    }
    try {
      res.json(await setOfferingResultAccessPolicy(
        req.params.offeringId!,
        req.user!.id,
        programmeWide(req.user!.roles),
        parsed.data.requireSurveyBeforeResults,
      ));
    } catch (error) { handleError(error, res); }
  });

  router.get("/manage/offerings/:offeringId/assessments/:assessmentItemId/groups", requirePermission("courses:write"), async (req, res) => {
    try { res.json(await groupAssessmentService.workspace(req.user!.id, programmeWide(req.user!.roles), req.params.offeringId!, req.params.assessmentItemId!)); } catch (error) { handleError(error, res); }
  });
  router.put("/manage/offerings/:offeringId/assessments/:assessmentItemId/groups", requirePermission("courses:write"), async (req, res) => {
    const parsed = SaveAssessmentGroupsInput.safeParse(req.body); if (!parsed.success) return void res.status(400).json({ error: "Invalid group configuration", details: parsed.error.flatten() });
    try { res.json(await groupAssessmentService.replaceGroups(req.user!.id, programmeWide(req.user!.roles), req.params.offeringId!, req.params.assessmentItemId!, parsed.data)); } catch (error) { handleError(error, res); }
  });
  router.put("/manage/offerings/:offeringId/assessments/:assessmentItemId/groups/:groupId/score", requirePermission("courses:write"), async (req, res) => {
    const parsed = SaveAssessmentGroupScoreInput.safeParse(req.body); if (!parsed.success) return void res.status(400).json({ error: "Invalid group score", details: parsed.error.flatten() });
    try { res.json(await groupAssessmentService.saveGroupScore(req.user!.id, programmeWide(req.user!.roles), req.params.offeringId!, req.params.assessmentItemId!, req.params.groupId!, parsed.data)); } catch (error) { handleError(error, res); }
  });
  router.put("/manage/offerings/:offeringId/assessments/:assessmentItemId/groups/:groupId/criteria", requirePermission("courses:write"), async (req, res) => {
    const parsed = SaveAssessmentSourceCriterionScoresInput.safeParse(req.body); if (!parsed.success) return void res.status(400).json({ error: "Invalid group criterion scores", details: parsed.error.flatten() });
    try { res.json(await groupAssessmentService.saveGroupCriteria(req.user!.id, programmeWide(req.user!.roles), req.params.offeringId!, req.params.assessmentItemId!, req.params.groupId!, parsed.data)); } catch (error) { handleError(error, res); }
  });
  router.put("/manage/offerings/:offeringId/assessments/:assessmentItemId/students/:enrollmentId/individual", requirePermission("courses:write"), async (req, res) => {
    const parsed = SaveAssessmentIndividualComponentInput.safeParse(req.body); if (!parsed.success) return void res.status(400).json({ error: "Invalid individual component", details: parsed.error.flatten() });
    try { res.json(await groupAssessmentService.saveIndividualComponent(req.user!.id, programmeWide(req.user!.roles), req.params.offeringId!, req.params.assessmentItemId!, req.params.enrollmentId!, parsed.data)); } catch (error) { handleError(error, res); }
  });
  router.put("/manage/offerings/:offeringId/assessments/:assessmentItemId/students/:enrollmentId/individual/criteria", requirePermission("courses:write"), async (req, res) => {
    const parsed = SaveAssessmentSourceCriterionScoresInput.safeParse(req.body); if (!parsed.success) return void res.status(400).json({ error: "Invalid individual criterion scores", details: parsed.error.flatten() });
    try { res.json(await groupAssessmentService.saveIndividualCriteria(req.user!.id, programmeWide(req.user!.roles), req.params.offeringId!, req.params.assessmentItemId!, req.params.enrollmentId!, parsed.data)); } catch (error) { handleError(error, res); }
  });
  router.post("/manage/offerings/:offeringId/assessments/:assessmentItemId/groups/:groupId/correct", requirePermission("courses:write"), async (req, res) => {
    const parsed = CorrectAssessmentGroupScoreInput.safeParse(req.body); if (!parsed.success) return void res.status(400).json({ error: "Invalid group correction", details: parsed.error.flatten() });
    try { res.json(await groupAssessmentService.correctGroupScore(req.user!.id, programmeWide(req.user!.roles), req.params.offeringId!, req.params.assessmentItemId!, req.params.groupId!, parsed.data)); } catch (error) { handleError(error, res); }
  });
  router.post("/manage/offerings/:offeringId/assessments/:assessmentItemId/students/:enrollmentId/individual/correct", requirePermission("courses:write"), async (req, res) => {
    const parsed = CorrectAssessmentIndividualComponentInput.safeParse(req.body); if (!parsed.success) return void res.status(400).json({ error: "Invalid individual correction", details: parsed.error.flatten() });
    try { res.json(await groupAssessmentService.correctIndividualComponent(req.user!.id, programmeWide(req.user!.roles), req.params.offeringId!, req.params.assessmentItemId!, req.params.enrollmentId!, parsed.data)); } catch (error) { handleError(error, res); }
  });
  router.get("/manage/results/review/:offeringId", requirePermission("courses:write"), async (req, res) => {
    try { res.json(await resultsLifecycleService.review(req.user!.id, programmeWide(req.user!.roles), req.params.offeringId!)); } catch (error) { handleError(error, res); }
  });
  router.get("/manage/results/corrections/:offeringId", requirePermission("courses:write"), async (req, res) => {
    try {
      res.json(await resultCorrectionsService.workspace(
        req.user!.id,
        programmeWide(req.user!.roles),
        req.params.offeringId!,
      ));
    } catch (error) { handleError(error, res); }
  });
  router.get("/manage/results/:assessmentResultId/corrections", requirePermission("courses:write"), async (req, res) => {
    try {
      res.json(await resultCorrectionsService.history(
        req.user!.id,
        programmeWide(req.user!.roles),
        req.params.assessmentResultId!,
      ));
    } catch (error) { handleError(error, res); }
  });
  router.post("/manage/announcements", requirePermission("courses:write"), async (req, res) => {
    const parsed = PublishAnnouncementInput.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid announcement", details: parsed.error.flatten() });
    try {
      const announcement = await studentPortalService.publishAnnouncement(
        req.user!.id,
        programmeWide(req.user!.roles),
        parsed.data,
      );
      res.status(201).json(announcement);
      if (registry.has("telegram")) {
        const telegram = registry.get<TelegramNotificationsContract>("telegram").service;
        void telegram.notifications.deliverAnnouncement({
          announcementId: announcement.id,
          offeringId: parsed.data.offeringId,
          title: parsed.data.title,
          body: parsed.data.body,
        }).catch((error) => console.error("Telegram announcement delivery failed", error));
      }
    } catch (error) { handleError(error, res); }
  });
  router.put("/manage/results", requirePermission("courses:write"), async (req, res) => {
    const parsed = SaveAssessmentResultInput.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid result", details: parsed.error.flatten() });
    try { res.json(await resultsLifecycleService.saveDraft(req.user!.id, programmeWide(req.user!.roles), parsed.data)); } catch (error) { handleError(error, res); }
  });
  router.post("/manage/results/import-drafts", requirePermission("courses:write"), async (req, res) => {
    const parsed = ImportAssessmentDraftsInput.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid draft import", details: parsed.error.flatten() });
    try { res.status(201).json(await resultsLifecycleService.importDrafts(req.user!.id, programmeWide(req.user!.roles), parsed.data)); } catch (error) { handleError(error, res); }
  });
  router.put("/manage/results/criteria", requirePermission("courses:write"), async (req, res) => {
    const parsed = SaveAssessmentCriterionScoresInput.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid criterion scores", details: parsed.error.flatten() });
      return;
    }
    try {
      res.json(await resultsLifecycleService.saveCriterionScores(req.user!.id, programmeWide(req.user!.roles), parsed.data));
    } catch (error) { handleError(error, res); }
  });
  router.post("/manage/results/publish", requirePermission("courses:write"), async (req, res) => {
    const parsed = PublishAssessmentResultsInput.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid publication request", details: parsed.error.flatten() });
    try { res.json(await resultsLifecycleService.publishAssessment(req.user!.id, programmeWide(req.user!.roles), parsed.data)); } catch (error) { handleError(error, res); }
  });
  router.post("/manage/results/finalize", requirePermission("courses:write"), async (req, res) => {
    const parsed = FinalizeAssessmentResultsInput.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid finalization request", details: parsed.error.flatten() });
    try { res.json(await resultsLifecycleService.finalizeAssessment(req.user!.id, programmeWide(req.user!.roles), parsed.data)); } catch (error) { handleError(error, res); }
  });
  router.post("/manage/results/correct", requirePermission("courses:write"), async (req, res) => {
    const parsed = CorrectFinalizedAssessmentResultInput.safeParse(req.body);
    if (!parsed.success) {
      return void res.status(400).json({ error: "Invalid correction request", details: parsed.error.flatten() });
    }
    try {
      res.json(await resultsLifecycleService.correctFinalized(
        req.user!.id,
        programmeWide(req.user!.roles),
        parsed.data,
      ));
    } catch (error) { handleError(error, res); }
  });
  router.put("/manage/deadlines", requirePermission("courses:write"), async (req, res) => {
    const parsed = SetAssessmentDeadlineInput.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid deadline", details: parsed.error.flatten() });
    try { res.json(await studentPortalService.setDeadline(req.user!.id, programmeWide(req.user!.roles), parsed.data)); } catch (error) { handleError(error, res); }
  });

  return router;
}
