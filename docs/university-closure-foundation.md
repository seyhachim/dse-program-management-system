# UC-R2A — dormant closure database foundation (#1400)

Base: ce13ddba60eed3414f44cbefbbf4812e0d33e9e9. No production data, private notices or historical changes.

## Decision and scope
The existing academic calendar owns semester dates (see academic-calendar-ownership.md). A separate backend-only registry owns closure decisions and evidence. Immutable revision rows are keyed by closureId/revision with predecessor constrained to the same academic year; scope is programme (derived from AcademicYear) and optional study years. Exact occurrence links require approved revisions, matching calendar year/programme/study year and exact positive overlap in Phnom Penh time. Unbound offerings and overnight meetings fail closed. Audit, revision and link rows are append-only. The link is not effective cancellation or proof of actual delivery. The later service must create revisions, links and audit events atomically, enforce workflow, current approved revision, scoped roles, campus/building/exceptions, stale previews, historical/attendance conflict handling and deduplicate overlapping affected minutes. No routes expose these tables in this PR. Do not insert UniversityClosed until consumer contracts and application workflow are ready. No public projection changes in this phase.

## Dependency inventory (activation gate)
| Surface | Existing dependency / required later work |
|---|---|
| Database | ClassSessionStatus CHECK; TeachingSessionReconciliationEvent category CHECK; occurrence unique meeting/date, legacy status unique offering/date. Add new status/category only with compatible readers/writers. |
| Shared types | packages/shared-types/src/class-delivery.ts, teaching-session-reconciliation.ts, academic-calendar.ts, weekly-teaching.ts; portal schedule impact schema. Extend read contracts and separate authoritative writes. |
| Backend offerings | class-delivery-service.ts exact/legacy writes, teaching-session-reconciliation-service.ts, attendance-service.ts, attendance-health.ts, monitor-lecturer-arrival-service.ts, monitor-teaching-timing-service.ts, teaching-session-delivery-service.ts, teaching-leave-service.ts, workload.ts. Protect existing facts, block closed roll call and require review of conflicts. |
| Dashboard | weekly-teaching-model.ts explicitly maps Holiday; weekly-teaching-service.ts reads Holiday/SemesterBreak and joins occurrence status. Distinct closure reporting without double counting. |
| Academic calendar | programme/academic-calendar-service.ts and router: published immutability, period rebind only for planned/active. Published-only projections. |
| Student | offerings/student-schedule-impact-service.ts currently joins approved leave only; student-portal/schedule-impact-service.ts hardcodes cancelled. Enrollment-scoped closure projection, no private evidence. Student attendance shares canonical summary. |
| Frontend | attendance-client, attendance-schedule, attendance-week-progress, roll-call dialogs, session-reconciliation-controls (HOLIDAY_REPORTED label), weekly-teaching-monitor-client (holiday exclusions), teaching-schedule-client, academic-calendar-client and portal academic calendar. Update labels, filters, closure state and cache invalidation. |
| Telegram | backend telegram/class-delivery-service.ts and frontend app/telegram/classes/[offeringId]/delivery/page.tsx explicit five-value union and options. Schedule impact/notification flows need approval-only projections. |
| Security | verify-db-security.ts exact inventory, backend-only RLS/grants; future authorization in registry plugin, no direct cross-plugin imports. |

Targeted source inspections and repository-tree inventory, not an exhaustive semantic search of every file (connector search unavailable). Before activation, run repo-wide rg for ClassSessionStatus, Holiday, HOLIDAY_REPORTED, approvedLeaveRequestId, schedule-impact, weekly teaching and status labels, trace routes/exports and add regression tests. No unverified claim of exhaustive inventory.

## Academic governance
AC-004/005/006/007/010/011/013/014/015; constitution is proposed development baseline, not institutional policy. RUPP source verification pending under restricted policy register. OBE: preserve contact/self-study/assessment allocation and approved CLO/PLOs. CDIO: no competency mapping change. AUN-QA: supporting delivery/QA evidence only, not accreditation or direct CLO evidence. No makeup or attendance calculation policy change. No real evidence or identifying fixture data in Git. Historical correction and deployment out of scope.

## Verification
Run isolated PostgreSQL CI migration/seed, UNIVERSITY_CLOSURE_DB_TESTS=1 bun test apps/backend/src/plugins/offerings/university-closure-db.test.ts, database security verifier, Prisma validate, typecheck, lint, test, test:backend, build. No tests were executed locally (Bun/PostgreSQL unavailable). Fresh CI must pass; upgrade-path migration on a disposable restored database, exhaustive activation inventory remain gates before deployment. Tests intentionally retain synthetic immutable rows; never enable against production.

## UC-R2A.1 acceptance follow-up
Initial CI at e46a929: canonical CI (including fresh migration, seed and security), academic governance and 20/21 checks passed; closure suite failed before exercising closure constraints because the synthetic published calendar lacked a source note. Fix the fixture, not the existing academic calendar constraint. Align closure study-year scope with the existing AcademicCalendarStudyYear range (1–4); tests cover invalid range and blank evidence. The independent upgrade rehearsal uses a disposable database, base migrations and synthetic existing records, then applies the additive migration and compares existing table contents. Consumer search evidence is emitted by the CI inventory step; semantic review remains required before activating UniversityClosed.
