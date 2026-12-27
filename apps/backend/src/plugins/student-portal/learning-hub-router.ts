import { Router, type Response } from "express";
import {
  CreateLearningHubLibraryVersionSchema, PublishLearningHubBatchSchema, SubmitLearningHubReadinessSchema,
  SubmitLearningHubPracticeSchema, SubmitLearningHubFeedbackSchema,
} from "@dse-pms/shared-types";
import { requireAuth } from "../../core/auth/middleware.ts";
import { requirePermission } from "../../core/permissions/index.ts";
import { PortalAccessError, PortalConflictError, PortalNotFoundError } from "./service.ts";
import { learningHubService } from "./learning-hub-service.ts";

function fail(res: Response, error: unknown) {
  if (error instanceof PortalAccessError) return res.status(403).json({ error: error.message });
  if (error instanceof PortalNotFoundError) return res.status(404).json({ error: error.message });
  if (error instanceof PortalConflictError || (error as { code?: string } | null)?.code === "P2002") return res.status(409).json({ error: error instanceof PortalConflictError ? error.message : "Record changed; reload and retry" });
  // Do not log submitted source code, student identities, quiz keys or request bodies.
  console.error("Learning Hub request failed");
  return res.status(500).json({ error: "Could not complete the Learning Hub request" });
}
export function createLearningHubRouter(): Router {
  const router = Router();
  const studentPath = "/courses/:offeringId/learning-hub";
  const staffPath = "/manage/offerings/:offeringId/learning-hub";
  // Scope middleware only to Learning Hub paths.
  router.use([studentPath, staffPath], requireAuth, (_req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store"); next();
  });
  router.get(studentPath + "/weeks/:weekId", requireAuth, requirePermission("student-portal:read"), async (req, res) => {
    try { res.json(await learningHubService.studentWeek(req.user!.id, req.params.offeringId!, req.params.weekId!)); }
    catch (error) { fail(res, error); }
  });
  router.post(studentPath + "/lessons/:lessonId/readiness", requireAuth, requirePermission("student-portal:read"), async (req, res) => {
    const parsed = SubmitLearningHubReadinessSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid readiness response" });
    try { res.status(201).json(await learningHubService.readiness(req.user!.id, req.params.offeringId!, req.params.lessonId!, parsed.data)); }
    catch (error) { fail(res, error); }
  });
  router.post(studentPath + "/lessons/:lessonId/submission", requireAuth, requirePermission("student-portal:read"), async (req, res) => {
    const parsed = SubmitLearningHubPracticeSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid practice submission" });
    try { res.status(201).json(await learningHubService.submit(req.user!.id, req.params.offeringId!, req.params.lessonId!, parsed.data)); }
    catch (error) { fail(res, error); }
  });
  router.get(staffPath, requireAuth, requirePermission("courses:write"), async (req, res) => {
    try { res.json(await learningHubService.staffIndex(req.user!, req.params.offeringId!)); }
    catch (error) { fail(res, error); }
  });
  router.get(staffPath + "/library/:versionId", requireAuth, requirePermission("courses:write"), async (req, res) => {
    try { res.json(await learningHubService.libraryDetail(req.user!, req.params.offeringId!, req.params.versionId!)); }
    catch (error) { fail(res, error); }
  });
  router.post(staffPath + "/library", requireAuth, requirePermission("courses:write"), async (req, res) => {
    const parsed = CreateLearningHubLibraryVersionSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Review the lesson and provide five valid questions" });
    try { res.status(201).json(await learningHubService.createLibraryVersion(req.user!, req.params.offeringId!, parsed.data)); }
    catch (error) { fail(res, error); }
  });
  router.post(staffPath + "/publications", requireAuth, requirePermission("courses:write"), async (req, res) => {
    const parsed = PublishLearningHubBatchSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Select distinct classes, approved weeks and valid schedules, then confirm review" });
    try { res.status(201).json(await learningHubService.publishBatch(req.user!, req.params.offeringId!, parsed.data)); }
    catch (error) { fail(res, error); }
  });
  router.get(staffPath + "/lessons/:lessonId", requireAuth, requirePermission("courses:write"), async (req, res) => {
    try { res.json(await learningHubService.staffRoster(req.user!, req.params.offeringId!, req.params.lessonId!)); }
    catch (error) { fail(res, error); }
  });
  router.get(staffPath + "/submissions/:submissionId", requireAuth, requirePermission("courses:write"), async (req, res) => {
    try { res.json(await learningHubService.staffSubmission(req.user!, req.params.offeringId!, req.params.submissionId!)); }
    catch (error) { fail(res, error); }
  });
  router.post(staffPath + "/submissions/:submissionId/feedback", requireAuth, requirePermission("courses:write"), async (req, res) => {
    const parsed = SubmitLearningHubFeedbackSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Invalid feedback" });
    try { res.status(201).json(await learningHubService.feedback(req.user!, req.params.offeringId!, req.params.submissionId!, parsed.data)); }
    catch (error) { fail(res, error); }
  });
  return router;
}
