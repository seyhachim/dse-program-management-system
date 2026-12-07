import { Router, type Request, type Response } from "express";
import { z } from "zod";
import {
  ReconciliationSessionKeySchema, SubmitSessionReconciliationSchema, ReviewSessionReconciliationSchema, ReconciliationOverviewRequestSchema,
} from "@dse-pms/shared-types";
import { requireAuth } from "../../core/auth/middleware.ts";
import {
  ReconciliationAuthorizationError, ReconciliationConflictError, ReconciliationNotFoundError,
  ReconciliationValidationError, teachingSessionReconciliationService,
} from "./teaching-session-reconciliation-service.ts";
import { TeachingSessionOccurrenceReferenceError, TeachingSessionOccurrenceValidationError } from "./class-delivery-service.ts";

function key(req: Request) {
  return ReconciliationSessionKeySchema.parse({
    offeringId: req.params.id, meetingId: req.params.meetingId, date: req.params.date,
  });
}
function handleError(error: unknown, res: Response) {
  if (error instanceof ReconciliationAuthorizationError) { res.status(403).json({ error: error.message }); return; }
  if (error instanceof ReconciliationNotFoundError || error instanceof TeachingSessionOccurrenceReferenceError) {
    res.status(404).json({ error: error.message }); return;
  }
  if (error instanceof ReconciliationValidationError || error instanceof TeachingSessionOccurrenceValidationError || error instanceof z.ZodError) {
    res.status(400).json({ error: "Invalid teaching session reconciliation" }); return;
  }
  if (error instanceof ReconciliationConflictError) { res.status(409).json({ error: error.message }); return; }
  // Do not log request bodies, explanations or raw database errors containing them.
  res.status(500).json({ error: "Could not process session reconciliation" });
}
function requireRevision(req: Request, res: Response): boolean {
  if (req.body?.expectedRevision === undefined) {
    res.status(428).json({ error: "Reload reconciliation before saving; expected revision is required" });
    return false;
  }
  return true;
}

export function createTeachingSessionReconciliationRouter(): Router {
  const router = Router();
  const path = "/:id/meetings/:meetingId/occurrences/:date/reconciliation";
  router.post("/:id/reconciliation/overview", requireAuth, async (req, res) => {
    try {
      const offeringId = z.string().uuid().parse(req.params.id);
      const { sessions } = ReconciliationOverviewRequestSchema.parse(req.body);
      res.set("Cache-Control", "private, no-store");
      res.json(await teachingSessionReconciliationService.overview(req.user!,offeringId,sessions));
    } catch (error) { handleError(error,res); }
  });
  router.get(path, requireAuth, async (req, res) => {
    try { res.json(await teachingSessionReconciliationService.get(req.user!, key(req))); }
    catch (error) { handleError(error,res); }
  });
  router.put(path, requireAuth, async (req, res) => {
    if (!requireRevision(req,res)) return;
    try {
      res.json(await teachingSessionReconciliationService.submit(req.user!,key(req),SubmitSessionReconciliationSchema.parse(req.body)));
    } catch (error) { handleError(error,res); }
  });
  router.post(path + "/review", requireAuth, async (req, res) => {
    if (!requireRevision(req,res)) return;
    try {
      res.json(await teachingSessionReconciliationService.review(req.user!,key(req),ReviewSessionReconciliationSchema.parse(req.body)));
    } catch (error) { handleError(error,res); }
  });
  router.get(path + "/history", requireAuth, async (req, res) => {
    try {
      const cursor = req.query.beforeRevision === undefined ? undefined
        : z.coerce.number().int().min(1).max(2147483647).parse(req.query.beforeRevision);
      res.json(await teachingSessionReconciliationService.history(req.user!,key(req),cursor));
    } catch (error) { handleError(error,res); }
  });
  return router;
}
