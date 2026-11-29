import { Router, type Request, type Response } from "express";
import { ZodError } from "zod";
import { requireAuth } from "../../core/auth/middleware.ts";
import { prisma } from "../../core/db/prisma.ts";
import { createExamVariantManagementService, ExamVariantAccessError, ExamVariantConflictError } from "../../core/academic/exam-variant-management.ts";
import type { AuthUser } from "../../core/auth/token.ts";
import { validateNeonStagingAuthEnvironment } from "../../core/config/auth.ts";
import { validateStagingTarget, verifyStagingDatabase } from "../../../scripts/verify-staging-db.ts";

type Env = NodeJS.ProcessEnv;
/** Disposable local CI or the single registered synthetic hosted pilot only.
 * Hosted startup independently verifies the actual database marker before listen.
 * This is not a production assessment release or policy activation flag. */
export function examWorkspacePilotKey(env: Env): Buffer | null {
  if (env.EXAM_VARIANT_WORKSPACE_ENABLED !== "true") return null;
  try {
    const raw = env.EXAM_VARIANT_PROPOSAL_KEY ?? "";
    if (!/^[a-fA-F0-9]{64}$/.test(raw)) return null;
    if (env.DSE_EXAM_UAT_ENVIRONMENT === "true") {
      if (env.NODE_ENV !== "production" || env.AUTH_MODE !== "neon-staging") return null;
      validateNeonStagingAuthEnvironment(env);
      validateStagingTarget(env);
    } else {
      if (!["development","test"].includes(env.NODE_ENV ?? "")) return null;
      const url = new URL(env.DATABASE_URL ?? "");
      if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") return null;
      if (!["localhost","127.0.0.1"].includes(url.hostname) || !["/dse_ci","/dse_exam_uat"].includes(url.pathname)) return null;
    }
    return Buffer.from(raw, "hex");
  } catch { return null; }
}
function safeError(error: unknown, res: Response) {
  if (error instanceof ZodError) { res.status(400).json({error:"Invalid examination workspace request"}); return; }
  if (error instanceof ExamVariantAccessError) { res.status(403).json({error:"Exam scope or permission unavailable"}); return; }
  if (error instanceof ExamVariantConflictError) { res.status(409).json({error:error.message}); return; }
  const e = error as { code?: string; meta?: { code?: string } } | null;
  if (e?.code === "P2034" || (e?.code === "P2010" && ["23503","23505","23514","40001","40P01","P0001"].includes(e.meta?.code ?? ""))) {
    res.status(409).json({error:"Academic integrity conflict; reload before retrying"}); return;
  }
  // Never log request bodies, signed proposals, private metadata or raw DB errors.
  res.status(500).json({error:"Examination workspace unavailable"});
}
export function createExamVariantWorkspaceRouter(env: Env = process.env): Router {
  const router = Router();
  const key = examWorkspacePilotKey(env);
  const service = key ? createExamVariantManagementService(prisma, key) : null;
  // Restrict middleware to this namespace only; disabled routes never query DB.
  router.use("/exam-variants", (_req, res, next) => {
    res.setHeader("Cache-Control","private, no-store");
    if (!service) { res.status(404).json({error:"Examination workspace disabled"}); return; }
    next();
  });
  router.use("/exam-variants", requireAuth);
  // Recheck the actual database identity before any hosted domain operation.
  // Reuses the existing read-only marker check; never log a URL or raw error.
  if (service && env.DSE_EXAM_UAT_ENVIRONMENT === "true") {
    router.use("/exam-variants", async (_req: Request, res: Response, next) => {
      try {
        const identity = validateStagingTarget(env);
        await verifyStagingDatabase(identity, async () => {
          const rows = await prisma.$queryRaw<Array<{ databaseName: string; databaseMarker: string | null }>>`
            SELECT current_database()::text AS "databaseName",
              shobj_description(oid, 'pg_database')::text AS "databaseMarker"
            FROM pg_database WHERE datname=current_database()`;
          if (rows.length !== 1) throw new Error("Cannot verify exam staging database");
          return rows[0]!;
        });
        next();
      } catch {
        res.status(503).json({error:"Examination staging identity unavailable"});
      }
    });
  }
  function endpoint(operation: (actor: AuthUser, data: unknown) => Promise<unknown>) {
    return async (req: Request, res: Response) => {
      try { res.json(await operation(req.user!, req.body)); }
      catch (error) { safeError(error,res); }
    };
  }
  if (service) {
    router.post("/exam-variants/workspace", endpoint(service.workspace));
    router.post("/exam-variants/preview", endpoint(async (actor, data) => (await service.prepare(actor, data)).snapshot));
    router.post("/exam-variants/submit", endpoint(service.submit));
    router.post("/exam-variants/decide", endpoint(service.decide));
    router.post("/exam-variants/permit", endpoint(service.permitOffering));
    router.post("/exam-variants/assign", endpoint(service.assignBulk));
    router.post("/exam-variants/history", endpoint(service.history));
    router.post("/exam-variants/resolve", endpoint(service.resolve));
    router.post("/exam-variants/grade", endpoint(service.gradeWorkspace));
    router.post("/exam-variants/grade/save", endpoint(service.saveGradeDraft));
    router.post("/exam-variants/academic", endpoint(service.academicWorkspace));
    router.post("/exam-variants/academic/submit", endpoint(service.submitAcademic));
    router.post("/exam-variants/academic/decide", endpoint(service.decideAcademic));
    router.post("/exam-variants/grade/moderate", endpoint(service.moderateSample));
    router.post("/exam-variants/clo/preview", endpoint(service.cloPreview));
  }
  return router;
}
