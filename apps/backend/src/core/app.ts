import cors from "cors";
import express, { type Express } from "express";
import { requireAuth } from "./auth/middleware.ts";
import { requirePermission } from "./permissions/index.ts";
import { createRequestTimingMiddleware } from "./performance/request-timing.ts";
import { registry } from "./plugins/registry.ts";
import { studentsPlugin } from "../plugins/students/index.ts";
import { lecturersPlugin } from "../plugins/lecturers/index.ts";
import { coursesPlugin } from "../plugins/courses/index.ts";
import { offeringsPlugin } from "../plugins/offerings/index.ts";
import { dashboardPlugin } from "../plugins/dashboard/index.ts";
import { methodsPlugin } from "../plugins/methods/index.ts";
import { rubricsPlugin } from "../plugins/rubrics/index.ts";
import { authPlugin } from "../plugins/auth/index.ts";
import { programmePlugin } from "../plugins/programme/index.ts";
import { teachingLearningPlugin } from "../plugins/teaching-learning/index.ts";
import { assessmentTemplatePlugin } from "../plugins/assessment-template/index.ts";
import { studentPortalPlugin } from "../plugins/student-portal/index.ts";
import { guardianRelationshipsPlugin } from "../plugins/guardian-relationships/index.ts";
import { qaPlugin } from "../plugins/qa/index.ts";
import { telegramPlugin } from "../plugins/telegram/index.ts";
import { communityPlugin } from "../plugins/community/index.ts";
import { studentHandbookPlugin } from "../plugins/student-handbook/index.ts";
import { finalProjectPlugin } from "../plugins/final-project/index.ts";
import { opportunitiesPlugin } from "../plugins/opportunities/index.ts";

/**
 * Builds the Express app: registers plugins, mounts each plugin router at
 * /api/{id}, and exposes /api/registry for nav/introspection. The core knows
 * nothing about any plugin's domain — it just iterates the registry.
 */
export function createApp(): Express {
  // Register plugins (one line per plugin — this is the only place they're listed).
  // Cross-plugin dependencies are resolved lazily at request time via the registry,
  // so registration order is not significant, but we list providers first for clarity.
  registry.register(studentsPlugin);
  registry.register(lecturersPlugin);
  registry.register(coursesPlugin);
  registry.register(offeringsPlugin);
  registry.register(dashboardPlugin);
  registry.register(methodsPlugin);
  registry.register(rubricsPlugin);
  registry.register(authPlugin);
  registry.register(programmePlugin);
  registry.register(teachingLearningPlugin);
  registry.register(assessmentTemplatePlugin);
  registry.register(studentPortalPlugin);
  registry.register(guardianRelationshipsPlugin);
  registry.register(qaPlugin);
  registry.register(telegramPlugin);
  registry.register(communityPlugin);
  registry.register(studentHandbookPlugin);
  registry.register(finalProjectPlugin);
  registry.register(opportunitiesPlugin);

  const app = express();

  const origins = (process.env.CORS_ORIGIN ?? "http://localhost:3000")
    .split(",")
    .map((o) => o.trim());
  app.use(cors({ origin: origins }));
  // The reviewed ILH library accepts up to twelve chapters plus bounded code examples.
  // Only this authenticated staff POST needs a larger JSON envelope; leave all other routes at 100 KB.
  app.post("/api/student-portal/manage/offerings/:offeringId/learning-hub/library",
    requireAuth, requirePermission("courses:write"), express.json({ limit: "4mb" }));
  app.use(express.json());
  app.use("/api", createRequestTimingMiddleware());

  app.get("/health", (_req, res) => res.json({ ok: true }));

  // Runtime introspection: the frontend can read the live manifest list.
  app.get("/api/registry", (_req, res) => res.json(registry.manifests()));

  // Mount every registered plugin's router at /api/{id}.
  for (const plugin of registry.all()) {
    app.use(`/api/${plugin.manifest.id}`, plugin.router);
  }

  return app;
}