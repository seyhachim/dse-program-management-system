import { describe, expect, test } from "bun:test";
import { PrismaClient } from "@prisma/client";
import { randomBytes, randomUUID } from "node:crypto";
import type { AuthUser } from "../auth/token.ts";
import { createExamVariantManagementService, ExamVariantAccessError, ExamVariantConflictError } from "./exam-variant-management.ts";

const dbDescribe = process.env.EXAM_VARIANT_DB_TESTS === "1" ? describe : describe.skip;
function assertCiDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (process.env.CI !== "true" || !["localhost", "127.0.0.1"].includes(url.hostname) ||
      url.pathname !== "/dse_ci" || url.username !== "ci" || url.searchParams.get("schema") !== "public") {
    throw new Error("Exam management tests require the isolated dse_ci database");
  }
}
function auth(id: string): AuthUser {
  // Deliberately forged/stale claims to prove the service uses live DB grants.
  return { id, email: "synthetic@example.invalid", roles: ["admin"], programmeRoles: [{ role: "admin", programmeId: null }] };
}

dbDescribe("exam variant management (#1371 Phase 2B)", () => {
  test("live grants, signed moderation, exact resolution, concurrent assignment and immutable history", async () => {
    assertCiDatabase();
    const db = new PrismaClient();
    const service = createExamVariantManagementService(db, randomBytes(32));
    const suffix = randomUUID();
    try {
      // Committed synthetic fixtures are necessary to exercise independent
      // serializable transactions. This disposable CI database is destroyed by CI.
      const f = await db.$transaction(async (tx) => {
        const lecturerRole = await tx.role.findUniqueOrThrow({ where: { slug: "lecturer" } });
        const coordinatorRole = await tx.role.findUniqueOrThrow({ where: { slug: "program_coordinator" } });
        const createUser = (label: string) => tx.user.create({ data: { name: "Synthetic " + label, email: label + "-" + suffix + "@example.invalid" } });
        const teacher = await createUser("teacher");
        const reviewer = await createUser("reviewer");
        const otherTeacher = await createUser("otherteacher");
        const outsider = await createUser("outsider");
        await tx.userRoleAssignment.createMany({ data: [
          { userId: teacher.id, roleId: lecturerRole.id, programmeId: "dse" },
          { userId: teacher.id, roleId: coordinatorRole.id, programmeId: "dse" },
          { userId: reviewer.id, roleId: coordinatorRole.id, programmeId: "dse" },
          { userId: otherTeacher.id, roleId: lecturerRole.id, programmeId: "dse" },
        ] });
        const course = await tx.course.create({ data: { programmeId: "dse", code: "EX-SVC-" + suffix, title: "Synthetic service exam" } });
        const spec = await tx.courseSpec.create({ data: { courseId: course.id, reviewStatus: "Approved", approvedAt: new Date(),
          clos: { create: [{ order: 0, description: "Synthetic analysis" }, { order: 1, description: "Synthetic practice" }] },
          assessmentItems: { create: ["exam","race-grade-first","race-variant-first","race-serializable","legacy","pilot-midterm","pilot-final"].map((id,order) => ({ id, order, name: "Synthetic "+id, type: "Exam", mode: "Individual" as const, status: "Active" as const, weight: id === "pilot-final" ? 15 : 20, cloCodes: ["CLO1", "CLO2"] })) } } });
        const offering = await tx.offering.create({ data: { courseId: course.id, courseSpecId: spec.id, term: suffix, sectionCode: "M1", lecturerId: teacher.id, status: "Active" } });
        const other = await tx.offering.create({ data: { courseId: course.id, courseSpecId: spec.id, term: suffix, sectionCode: "M2", lecturerId: otherTeacher.id, status: "Active" } });
        const student = await tx.student.create({ data: { name: "Synthetic student", studentId: "EX-SVC-" + suffix } });
        const enrolled = await tx.enrollment.create({ data: { offeringId: offering.id, studentId: student.id } });
        const foreign = await tx.enrollment.create({ data: { offeringId: other.id, studentId: student.id } });
        const instrument = await tx.rubric.create({ data: { name: "Synthetic scheme", type: "assessment", instrumentKind: "marking_scheme", status: "Draft", ownerId: teacher.id,
          criterionRows: { create: [{ id: "Q1", name: "Q1", order: 0, maxPoints: 70 }, { id: "Q2", name: "Q2", order: 1, maxPoints: 30 }] } } });
        await tx.rubric.update({ where: { id: instrument.id }, data: { status: "Active" } });
        return { teacher, reviewer, otherTeacher, outsider, spec, offering, other, enrolled, foreign, instrument, coordinatorRole };
      });
      const teacher = auth(f.teacher.id);
      const reviewer = auth(f.reviewer.id);
      const outsider = auth(f.outsider.id);
      const otherTeacher = auth(f.otherTeacher.id);
      const scope = { offeringId: f.offering.id, assessmentItemId: "exam" };
      const mappings = [{ questionId: "Q1", cloCode: "CLO1", evidence: "direct" }, { questionId: "Q2", cloCode: "CLO2", evidence: "supporting" }];
      const prepare = { ...scope, variantId: "A", revision: 1, instrumentId: f.instrument.id, examMaximum: 100, mappings };
      await expect(service.prepare(outsider, prepare)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.prepare(otherTeacher, prepare)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.prepare(teacher, { ...prepare, mappings: [mappings[0], mappings[0]] })).rejects.toBeInstanceOf(ExamVariantConflictError);
      await expect(service.prepare(teacher, { ...prepare, mappings: [{ ...mappings[0], cloCode: "CLO9" }, mappings[1]] })).rejects.toBeInstanceOf(ExamVariantConflictError);
      const a = await service.prepare(teacher, prepare);
      expect(a.snapshot.questions[0]?.maxPoints).toBe(70);
      const approval = { token: a.token, expectedHash: a.snapshot.variantHash, moderationRef: "synthetic-moderation-A" };
      await expect(service.approve(teacher, approval)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.approve(outsider, approval)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.approve(reviewer, { ...approval, token: "x" + a.token })).rejects.toBeInstanceOf(ExamVariantAccessError);
      const b = await service.prepare(teacher, { ...prepare, variantId: "B" });
      await expect(service.approve(reviewer, { ...approval, expectedHash: b.snapshot.variantHash })).rejects.toBeInstanceOf(ExamVariantConflictError);
      expect(await service.approve(reviewer, approval)).toEqual(a.snapshot);
      await expect(service.approve(reviewer, approval)).rejects.toBeInstanceOf(ExamVariantConflictError);
      await service.approve(reviewer, { token: b.token, expectedHash: b.snapshot.variantHash, moderationRef: "synthetic-moderation-B" });
      const initial = { ...scope, enrollmentId: f.enrolled.id, variantId: "A", variantHash: a.snapshot.variantHash,
        expectedRevision: 0, reason: "Actual paper confirmed", evidenceRef: "synthetic-script" };
      await expect(service.assign(outsider, initial)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.assign(reviewer, initial)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.assign(teacher, { ...initial, enrollmentId: f.foreign.id })).rejects.toBeInstanceOf(ExamVariantAccessError);
      const otherInput = { ...initial, offeringId: f.other.id, enrollmentId: f.foreign.id };
      await expect(service.assign(otherTeacher, otherInput)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await service.permitOffering(reviewer, { offeringId: f.other.id, assessmentItemId: "exam", variantId: "A", variantHash: a.snapshot.variantHash });
      await service.assign(otherTeacher, otherInput);
      const attempts = await Promise.allSettled([service.assign(teacher, initial), service.assign(teacher, initial)]);
      expect(attempts.filter((x) => x.status === "fulfilled")).toHaveLength(1);
      expect(attempts.filter((x) => x.status === "rejected")).toHaveLength(1);
      const resolve = { ...scope, enrollmentId: f.enrolled.id };
      const first = await service.resolve(teacher, resolve);
      expect(first.assignment.revision).toBe(1);
      expect(first.snapshot).toEqual(a.snapshot);
      await expect(service.resolve(outsider, resolve)).rejects.toBeInstanceOf(ExamVariantAccessError);
      const correction = { ...initial, variantId: "B", variantHash: b.snapshot.variantHash, expectedRevision: 1, reason: "Correct actual paper" };
      const second = await service.assign(teacher, correction);
      expect(second.revision).toBe(2);
      await expect(service.assign(teacher, correction)).rejects.toBeInstanceOf(ExamVariantConflictError);
      expect((await service.resolve(reviewer, resolve)).snapshot).toEqual(b.snapshot);
      const events = await db.$queryRaw<Array<{ revision: number; actorId: string; previousVariantId: string | null; variantId: string }>>`
        SELECT revision,"actorId","previousVariantId","variantId" FROM exam_variant."ExamAssignmentEvent" WHERE "assignmentId"=${second.id} ORDER BY revision`;
      expect(events).toEqual([{ revision: 1, actorId: teacher.id, previousVariantId: null, variantId: "A" },
        { revision: 2, actorId: teacher.id, previousVariantId: "A", variantId: "B" }]);
      // Phase 2C: durable queue, one terminal decision, exact offering scope.
      const previewC = await service.prepare(teacher, { ...prepare, variantId: "C" });
      const requestC = { ...prepare, variantId: "C", expectedHash: previewC.snapshot.variantHash };
      await expect(service.submit(teacher, { ...requestC, expectedHash: a.snapshot.variantHash })).rejects.toBeInstanceOf(ExamVariantConflictError);
      const submitted = await service.submit(teacher, requestC);
      await expect(service.submit(teacher, requestC)).rejects.toBeInstanceOf(ExamVariantConflictError);
      const decision = { ...scope, submissionId: submitted.id, expectedHash: submitted.snapshot.variantHash,
        decision: "Approved", decisionRef: "synthetic-moderation-C" };
      await expect(service.decide(teacher, decision)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.decide(outsider, decision)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.decide(reviewer, { ...decision, offeringId: f.other.id })).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.decide(reviewer, { ...decision, expectedHash: a.snapshot.variantHash })).rejects.toBeInstanceOf(ExamVariantConflictError);
      const beforeReview = await service.workspace(teacher, scope);
      expect(beforeReview.submissions.find(s => s.id === submitted.id)?.status).toBe("Pending");
      expect(beforeReview.papers.some(p => p.variantId === "C")).toBe(false);
      await expect(service.workspace(outsider, scope)).rejects.toBeInstanceOf(ExamVariantAccessError);
      expect((await service.workspace(otherTeacher, { ...scope, offeringId: f.other.id })).submissions).toHaveLength(0);
      expect(await service.decide(reviewer, decision)).toEqual({ id: submitted.id, status: "Approved" });
      await expect(service.decide(reviewer, decision)).rejects.toBeInstanceOf(ExamVariantConflictError);
      const previewD = await service.prepare(teacher, { ...prepare, variantId: "D" });
      const requestD = { ...prepare, variantId: "D", expectedHash: previewD.snapshot.variantHash };
      const returned = await service.submit(teacher, requestD);
      await service.decide(reviewer, { ...decision, submissionId: returned.id, expectedHash: returned.snapshot.variantHash,
        decision: "Returned", decisionRef: "Review CLO mapping" });
      const resubmitted = await service.submit(teacher, requestD);
      expect(resubmitted.id).not.toBe(returned.id);
      const afterReview = await service.workspace(reviewer, scope);
      expect(afterReview.submissions.find(s => s.id === returned.id)?.status).toBe("Returned");
      expect(afterReview.papers.find(p => p.variantId === "C")?.permitted).toBe(true);
      await expect((async () => await db.$executeRaw`UPDATE exam_variant."ExamModerationSubmission" SET "decisionRef"='forged' WHERE id=${submitted.id}`)()).rejects.toThrow("Moderation submission is immutable");
      await expect((async () => await db.$executeRaw`DELETE FROM exam_variant."ExamModerationSubmission" WHERE id=${submitted.id}`)()).rejects.toThrow("Moderation history is immutable");
      const probeStudent = await db.student.create({ data: { name: "Synthetic batch probe", studentId: "BATCH-" + suffix } });
      const probe = await db.enrollment.create({ data: { offeringId: f.offering.id, studentId: probeStudent.id } });
      const entry = { enrollmentId: probe.id, variantId: "C", variantHash: submitted.snapshot.variantHash, expectedRevision: 0, reason: "Verified actual paper", evidenceRef: "synthetic-batch" };
      await expect(service.assignBulk(teacher, { ...scope, entries: [entry, entry] })).rejects.toBeInstanceOf(ExamVariantConflictError);
      await expect(service.assignBulk(teacher, { ...scope, entries: [entry, { ...entry, enrollmentId: f.foreign.id }] })).rejects.toBeInstanceOf(ExamVariantAccessError);
      expect((await service.workspace(teacher, scope)).roster.find(r => r.enrollmentId === probe.id)?.assignment).toBeNull();
      expect(await service.assignBulk(teacher, { ...scope, entries: [entry] })).toHaveLength(1);
      expect((await service.history(teacher, { ...scope, enrollmentId: probe.id }))[0]?.variantId).toBe("C");
      await expect(service.history(otherTeacher, { ...scope, enrollmentId: probe.id })).rejects.toBeInstanceOf(ExamVariantAccessError);
      // Phase 3B.1: academic dossier gates new grades and binds exact paper metadata.
      const academicA={...scope,variantId:a.snapshot.variantId,variantHash:a.snapshot.variantHash};
      const academicB={...scope,variantId:b.snapshot.variantId,variantHash:b.snapshot.variantHash};
      const blueprint={durationMinutes:90,conditions:"Synthetic closed book",restrictedSchemeRef:"synthetic-scheme",
        components:[{questionId:"Q1",parentLabel:"Q1",componentLabel:"a",topic:"Synthetic analysis",bloom:"Analyze",expectedAnswerRef:"synthetic-answer-1",partialCredit:"Synthetic partial credit rule"},
          {questionId:"Q2",parentLabel:"Q1",componentLabel:"b",topic:"Synthetic interpretation",bloom:"Apply",expectedAnswerRef:"synthetic-answer-2",partialCredit:"Synthetic partial credit rule"}]};
      const approvalChecks={coverage:true,cognitiveDemand:true,difficulty:true,workload:true,scoringRules:true,fairness:true,rationale:"Synthetic independent comparison reviewed"};
      const lockedGrade=await service.gradeWorkspace(teacher,resolve);
      expect(lockedGrade.canEdit).toBe(false);
      await expect(service.saveGradeDraft(teacher,{...resolve,assignmentId:lockedGrade.assignment.id,assignmentRevision:lockedGrade.assignment.revision,
        variantHash:lockedGrade.assignment.variantHash,expectedGradeRevision:0,marks:[{questionId:"Q1",score:0},{questionId:"Q2",score:null}]})).rejects.toThrow("Approved academic marking dossier required");
      await expect(service.academicWorkspace(outsider,academicA)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.submitAcademic(otherTeacher,{...academicA,baselineId:null,blueprint})).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.submitAcademic(teacher,{...academicA,baselineId:null,blueprint:{...blueprint,components:[blueprint.components[0],blueprint.components[0]]}})).rejects.toBeInstanceOf(ExamVariantConflictError);
      const baseDossier=await service.submitAcademic(teacher,{...academicA,baselineId:null,blueprint});
      await expect(service.decideAcademic(teacher,{...academicA,dossierId:baseDossier.id,decision:"Approved",review:approvalChecks})).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.decideAcademic(reviewer,{...academicA,dossierId:baseDossier.id,decision:"Approved",review:{...approvalChecks,difficulty:false}})).rejects.toThrow();
      expect((await service.academicWorkspace(reviewer,academicA)).dossiers[0]?.blueprint.components.map(q=>[q.questionId,q.maxPoints,q.cloCode,q.evidence])).toEqual([["Q1",70,"CLO1","direct"],["Q2",30,"CLO2","supporting"]]);
      await service.decideAcademic(reviewer,{...academicA,dossierId:baseDossier.id,decision:"Approved",review:approvalChecks});
      expect((await service.academicWorkspace(teacher,academicA)).baseline?.id).toBe(baseDossier.id);
      await expect(service.submitAcademic(teacher,{...academicB,baselineId:null,blueprint})).rejects.toThrow("Academic baseline changed");
      const draftDossier=await service.submitAcademic(teacher,{...academicB,baselineId:baseDossier.id,blueprint});
      await service.decideAcademic(reviewer,{...academicB,dossierId:draftDossier.id,decision:"Returned",review:{rationale:"Synthetic revision requested"}});
      const revisedDossier=await service.submitAcademic(teacher,{...academicB,baselineId:baseDossier.id,blueprint});
      await service.decideAcademic(reviewer,{...academicB,dossierId:revisedDossier.id,decision:"Approved",review:approvalChecks});
      expect((await service.academicWorkspace(teacher,academicB)).dossiers.find(d=>d.id===draftDossier.id)?.status).toBe("Returned");
      await expect((async()=>await db.$executeRaw`UPDATE exam_variant."ExamAcademicDossier" SET blueprint='{}'::jsonb WHERE id=${revisedDossier.id}`)()).rejects.toThrow("immutable");
      await expect((async()=>await db.$executeRaw`DELETE FROM exam_variant."ExamAcademicDossier" WHERE id=${revisedDossier.id}`)()).rejects.toThrow("immutable");
      // Phase 3B: exact paper, explicit null versus zero, immutable grading revisions.
      const grade = await service.gradeWorkspace(teacher, resolve);
      expect(grade.gradeRevision).toBe(0);
      expect(grade.snapshot.variantHash).toBe(b.snapshot.variantHash);
      expect(grade.marks.map(m=>m.score)).toEqual([null,null]);
      expect(grade.earnedPoints).toBeNull();
      expect(grade.canEdit).toBe(true);
      expect(grade.academicDossierId).toBe(revisedDossier.id);
      expect((await service.gradeWorkspace(reviewer,resolve)).canEdit).toBe(false);
      await expect(service.gradeWorkspace(outsider,resolve)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.gradeWorkspace(otherTeacher,resolve)).rejects.toBeInstanceOf(ExamVariantAccessError);
      const gradeInput = {...resolve,assignmentId:grade.assignment.id,assignmentRevision:grade.assignment.revision,
        variantHash:grade.assignment.variantHash,expectedGradeRevision:0,marks:[{questionId:"Q1",score:0},{questionId:"Q2",score:null}]};
      await expect(service.saveGradeDraft(reviewer,gradeInput)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.saveGradeDraft(outsider,gradeInput)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.saveGradeDraft(teacher,{...gradeInput,variantHash:a.snapshot.variantHash})).rejects.toBeInstanceOf(ExamVariantConflictError);
      await expect(service.saveGradeDraft(teacher,{...gradeInput,assignmentRevision:1})).rejects.toBeInstanceOf(ExamVariantConflictError);
      await expect(service.saveGradeDraft(teacher,{...gradeInput,assignmentId:probe.id})).rejects.toBeInstanceOf(ExamVariantConflictError);
      await expect(service.saveGradeDraft(teacher,{...gradeInput,marks:[gradeInput.marks[0]]})).rejects.toBeInstanceOf(ExamVariantConflictError);
      await expect(service.saveGradeDraft(teacher,{...gradeInput,marks:[gradeInput.marks[0],gradeInput.marks[0]]})).rejects.toBeInstanceOf(ExamVariantConflictError);
      await expect(service.saveGradeDraft(teacher,{...gradeInput,marks:[gradeInput.marks[0],{questionId:"UNKNOWN",score:0}]})).rejects.toBeInstanceOf(ExamVariantConflictError);
      await expect(service.saveGradeDraft(teacher,{...gradeInput,marks:[{questionId:"Q1",score:71},gradeInput.marks[1]]})).rejects.toBeInstanceOf(ExamVariantConflictError);
      const partial = await service.saveGradeDraft(teacher,{...gradeInput,feedback:[{questionId:"Q1",comment:"Synthetic feedback"}]});
      expect(partial.feedback).toEqual([{questionId:"Q1",comment:"Synthetic feedback"}]);
      expect(partial.savedDossierId).toBe(revisedDossier.id);
      await expect(service.moderateSample(reviewer,{...resolve,assignmentId:grade.assignment.id,gradeRevision:1,outcome:"Accepted",reason:"Synthetic review rationale",sampleRef:"synthetic-script"})).rejects.toBeInstanceOf(ExamVariantConflictError);
      expect(partial.gradeRevision).toBe(1);
      expect(partial.complete).toBe(false);
      expect(partial.earnedPoints).toBeNull();
      expect(partial.marks.map(m=>m.score)).toEqual([0,null]);
      expect((await service.gradeWorkspace(teacher,resolve)).marks).toEqual(partial.marks);
      await expect(service.assign(teacher,{...initial,expectedRevision:2})).rejects.toThrow("Saved question marks lock");
      // Raw SQL cannot bypass the service-level assignment protection.
      await expect((async()=>await db.$executeRaw`UPDATE exam_variant."ExamPaperAssignment" SET revision=3,"variantId"='A',"variantHash"=${a.snapshot.variantHash} WHERE id=${grade.assignment.id}`)()).rejects.toThrow();
      const completedInput = {...gradeInput,expectedGradeRevision:1,marks:[{questionId:"Q2",score:30},{questionId:"Q1",score:0}]};
      const gradeRace = await Promise.allSettled([service.saveGradeDraft(teacher,completedInput),service.saveGradeDraft(teacher,completedInput)]);
      expect(gradeRace.filter(x=>x.status==="fulfilled")).toHaveLength(1);
      expect(gradeRace.filter(x=>x.status==="rejected")).toHaveLength(1);
      const completed = await service.gradeWorkspace(teacher,resolve);
      expect(completed.gradeRevision).toBe(2);
      expect(completed.complete).toBe(true);
      expect(completed.earnedPoints).toBe(30);
      expect(completed.maximumPoints).toBe(100);
      expect((await service.saveGradeDraft(teacher,{...completedInput,expectedGradeRevision:2})).gradeRevision).toBe(2);
      expect(completed.feedback).toEqual(partial.feedback);
      const sample={...resolve,assignmentId:grade.assignment.id,gradeRevision:2,outcome:"Accepted",reason:"Synthetic review rationale",sampleRef:"synthetic-script"};
      await expect(service.moderateSample(teacher,sample)).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.moderateSample(outsider,sample)).rejects.toBeInstanceOf(ExamVariantAccessError);
      expect((await service.moderateSample(reviewer,sample)).sampleModeration?.outcome).toBe("Accepted");
      await expect(service.moderateSample(reviewer,sample)).rejects.toBeInstanceOf(ExamVariantConflictError);
      await expect((async()=>await db.$executeRaw`UPDATE exam_variant."ExamSampleModeration" SET outcome='ChangesRequired' WHERE "assignmentId"=${grade.assignment.id}`)()).rejects.toThrow("immutable");
      const revisions = await db.$queryRaw<Array<{revision:number;complete:boolean;earnedPoints:number|null}>>`SELECT revision,complete,"earnedPoints" FROM exam_variant."ExamGradeRevision" WHERE "assignmentId"=${grade.assignment.id} ORDER BY revision`;
      expect(revisions).toEqual([{revision:1,complete:false,earnedPoints:null},{revision:2,complete:true,earnedPoints:30}]);
      await expect((async()=>await db.$executeRaw`UPDATE exam_variant."ExamGradeRevision" SET "earnedPoints"=99 WHERE "assignmentId"=${grade.assignment.id}`)()).rejects.toThrow("immutable");
      await expect((async()=>await db.$executeRaw`DELETE FROM exam_variant."ExamGradeRevision" WHERE "assignmentId"=${grade.assignment.id}`)()).rejects.toThrow("immutable");
      await expect((async()=>await db.$executeRaw`INSERT INTO exam_variant."ExamGradeRevision" ("assignmentId","assignmentRevision","variantId","variantHash",revision,marks,complete,"earnedPoints","maximumPoints","actorId")
        VALUES (${grade.assignment.id},${grade.assignment.revision},${grade.assignment.variantId},${grade.assignment.variantHash},3,${JSON.stringify(completed.marks)}::jsonb,true,99,100,${f.teacher.id})`)()).rejects.toThrow("Grade total or completeness mismatch");
      expect((await service.workspace(teacher,scope)).roster.find(r=>r.enrollmentId===f.enrolled.id)?.grade).toEqual({revision:2,complete:true});
      expect(await db.assessmentResult.count({where:{courseSpecId:f.spec.id,assessmentItemId:"exam"}})).toBe(0);
      await expect((async()=>await db.$executeRaw`INSERT INTO exam_variant."ExamGradeRevision" ("assignmentId","assignmentRevision","variantId","variantHash",revision,marks,complete,"earnedPoints","maximumPoints","actorId") VALUES (${grade.assignment.id},${grade.assignment.revision},${grade.assignment.variantId},${grade.assignment.variantHash},3,${JSON.stringify(completed.marks)}::jsonb,true,30,100,${f.teacher.id})`)()).rejects.toThrow("Approved academic marking dossier required");
      await expect(service.saveGradeDraft(teacher,{...completedInput,expectedGradeRevision:2,feedback:[{questionId:"UNKNOWN",comment:"Synthetic comment"}]})).rejects.toBeInstanceOf(ExamVariantConflictError);
      await expect(service.saveGradeDraft(teacher,{...completedInput,expectedGradeRevision:2,feedback:[{questionId:"Q1",comment:"First"},{questionId:"Q1",comment:"Second"}]})).rejects.toBeInstanceOf(ExamVariantConflictError);
      const editedFeedback=await service.saveGradeDraft(teacher,{...completedInput,expectedGradeRevision:2,feedback:[{questionId:"Q1",comment:"Revised synthetic feedback"}]});
      expect(editedFeedback.gradeRevision).toBe(3);
      expect(editedFeedback.earnedPoints).toBe(30);
      expect(editedFeedback.sampleModeration).toBeNull();
      expect((await db.$queryRaw<Array<{outcome:string}>>`SELECT outcome FROM exam_variant."ExamSampleModeration" WHERE "assignmentId"=${grade.assignment.id} AND "gradeRevision"=2`)[0]?.outcome).toBe("Accepted");
      await expect(service.moderateSample(reviewer,sample)).rejects.toBeInstanceOf(ExamVariantConflictError);
      // Phase 3C.1: authorized diagnostic only, exact current draft provenance.
      const preview=await service.cloPreview(teacher,{...scope,scenarioThreshold:50});
      expect(preview.official).toBe(false);
      expect(preview.population).toBe(2);
      expect(preview.students.find(s=>s.enrollmentId===f.enrolled.id)).toMatchObject({variantHash:b.snapshot.variantHash,gradeRevision:3,dossierId:revisedDossier.id,status:"available",sampleOutcome:null});
      expect(preview.students.find(s=>s.enrollmentId===probe.id)?.status).toBe("ungraded");
      expect(preview.students.find(s=>s.enrollmentId===f.enrolled.id)?.evidence.find(e=>e.cloCode==="CLO1"&&e.role==="direct")).toMatchObject({earnedPoints:0,plannedMaximum:70,percentage:0,meetsScenario:false});
      expect(preview.rows.find(r=>r.cloCode==="CLO2"&&r.role==="supporting")).toMatchObject({mapped:2,available:1,missing:1,meanPercentage:100,meetsScenarioRate:null});
      expect((await service.cloPreview(reviewer,{...scope,scenarioThreshold:50})).calculationHash).toBe(preview.calculationHash);
      expect((await service.cloPreview(teacher,{...scope,scenarioThreshold:null})).rows.every(r=>r.meetsScenarioCount===null)).toBe(true);
      await expect(service.cloPreview(outsider,{...scope,scenarioThreshold:50})).rejects.toBeInstanceOf(ExamVariantAccessError);
      await expect(service.cloPreview(otherTeacher,{...scope,scenarioThreshold:50})).rejects.toBeInstanceOf(ExamVariantAccessError);
      expect((await service.cloPreview(otherTeacher,{...scope,offeringId:f.other.id,scenarioThreshold:50})).students.map(s=>s.enrollmentId)).toEqual([f.foreign.id]);
      await service.moderateSample(reviewer,{...sample,gradeRevision:3,outcome:"ChangesRequired"});
      const flagged=await service.cloPreview(teacher,{...scope,scenarioThreshold:50});
      expect(flagged.students.find(s=>s.enrollmentId===f.enrolled.id)?.status).toBe("changes-required");
      expect(flagged.rows.every(r=>r.available===0&&r.meanPercentage===null)).toBe(true);
      expect(flagged.calculationHash).not.toBe(preview.calculationHash);
      expect(await db.assessmentResult.count({where:{courseSpecId:f.spec.id,assessmentItemId:"exam"}})).toBe(0);
      expect(await db.qaCloAttainmentSnapshot.count({where:{offeringId:f.offering.id}})).toBe(0);
      // Phase 3A: legacy marks cannot coexist with a configured assessment.
      const rawMark = (tx: Pick<typeof db,"$executeRaw">, itemId: string, enrollmentId: string = f.enrolled.id) => tx.$executeRaw`
        INSERT INTO public."AssessmentResult" (id,"enrollmentId","courseSpecId","assessmentItemId",score,"maxScore","updatedAt")
        VALUES (${randomUUID()},${enrollmentId},${f.spec.id},${itemId},80,100,now())`;
      const configure = (tx: Pick<typeof db,"$executeRaw">, itemId: string) => tx.$executeRaw`
        INSERT INTO exam_variant."ExamConfiguration" ("courseSpecId","assessmentItemId","courseId","programmeId","examMaximum","createdById")
        VALUES (${f.spec.id},${itemId},${f.offering.courseId},'dse',100,${f.reviewer.id})`;
      await expect((async () => await rawMark(db,"exam"))()).rejects.toThrow("variant-aware grading");
      await expect((async () => await rawMark(db,"exam",f.foreign.id))()).rejects.toThrow("variant-aware grading");
      const { resultsLifecycleService } = await import("../../plugins/student-portal/results-lifecycle.ts");
      await expect(resultsLifecycleService.saveDraft(f.teacher.id, false, { enrollmentId: f.enrolled.id, assessmentItemId: "exam", score: 80, maxScore: 100, feedback: "" })).rejects.toThrow("variant-aware grading");
      await expect(resultsLifecycleService.saveCriterionScores(f.teacher.id, false, { enrollmentId: f.enrolled.id, assessmentItemId: "exam", scores: [] })).rejects.toThrow("variant-aware grading");
      await expect(resultsLifecycleService.publishAssessment(f.teacher.id, false, scope)).rejects.toThrow("variant-aware grading");
      await expect(resultsLifecycleService.finalizeAssessment(f.teacher.id, false, scope)).rejects.toThrow("variant-aware grading");
      // The original legacy workflow remains writable, publishable and finalizable.
      const mark = await db.assessmentResult.create({ data: { enrollmentId: f.enrolled.id, courseSpecId: f.spec.id, assessmentItemId: "legacy", score: 80, maxScore: 100 } });
      const edited = await db.assessmentResult.update({ where: { id: mark.id }, data: { score: 81 } });
      expect(edited.score).toBe(81);
      const published = await db.assessmentResult.update({ where: { id: mark.id }, data: { publishedAt: new Date(), publishedById: f.teacher.id } });
      expect(published.publishedAt).not.toBeNull();
      const finalized = await db.assessmentResult.update({ where: { id: mark.id }, data: { finalizedAt: new Date(), finalizedById: f.teacher.id } });
      expect(finalized.finalizedAt).not.toBeNull();
      await expect((async () => await configure(db,"legacy"))()).rejects.toThrow("historical reconciliation");
      expect(await db.assessmentResult.findUniqueOrThrow({ where: { id: mark.id } })).toEqual(finalized);
      // Test both winner orders with separate committed transactions. The second
      // starts while the first owns the durable fence, and may block until commit.
      for (const [itemId, gradeFirst] of [["race-grade-first",true],["race-variant-first",false]] as const) {
        let firstReady!: () => void;
        let release!: () => void;
        const ready = new Promise<void>(r => { firstReady=r; });
        const gate = new Promise<void>(r => { release=r; });
        const first = db.$transaction(async tx => {
          if (gradeFirst) await rawMark(tx,itemId); else await configure(tx,itemId);
          firstReady(); await gate;
        }, { timeout: 20000 });
        // Also reject ready if fixture creation itself fails instead of hanging.
        await Promise.race([ready,first]);
        const second = db.$transaction(async tx => {
          if (gradeFirst) await configure(tx,itemId); else await rawMark(tx,itemId);
        }, { timeout: 20000 });
        const settled = Promise.allSettled([first,second]);
        release();
        const outcomes = await settled;
        expect(outcomes[0]?.status).toBe("fulfilled");
        expect(outcomes[1]?.status).toBe("rejected");
        expect(await db.assessmentResult.count({where:{courseSpecId:f.spec.id,assessmentItemId:itemId}})).toBe(gradeFirst?1:0);
        const modes = await db.$queryRaw<Array<{mode:string}>>`SELECT mode FROM exam_variant."ExamGradingFence"
          WHERE "courseSpecId"=${f.spec.id} AND "assessmentItemId"=${itemId}`;
        expect(modes).toEqual([{mode:gradeFirst?"legacy":"variant"}]);
      }
      // A pre-existing Serializable snapshot must not evade a committed
      // configuration, even though it cannot see that configuration itself.
      let snapshotReady!: () => void;
      let resume!: () => void;
      const snapshotGate = new Promise<void>(r => { snapshotReady=r; });
      const resumeGate = new Promise<void>(r => { resume=r; });
      const stale = db.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM public."CourseSpec" WHERE id=${f.spec.id}`;
        snapshotReady(); await resumeGate;
        await rawMark(tx,"race-serializable");
      }, { isolationLevel:"Serializable",timeout:20000 });
      const staleResult = Promise.allSettled([stale]);
      await Promise.race([snapshotGate,stale]);
      try { await configure(db,"race-serializable"); } finally { resume(); }
      expect((await staleResult)[0]?.status).toBe("rejected");
      expect(await db.assessmentResult.count({where:{courseSpecId:f.spec.id,assessmentItemId:"race-serializable"}})).toBe(0);
      // Prospective section-specific pilot: share the exact A/B versions across
      // offerings, permit C only in M2, and keep midterm/final independent.
      // All instruments, students, actors and marks here are synthetic CI data.
      const pilotHashes: string[] = [];
      const pilotAssignments: string[] = [];
      for (const assessmentItemId of ["pilot-midterm", "pilot-final"]) {
        const m1 = { offeringId: f.offering.id, assessmentItemId };
        const m2 = { offeringId: f.other.id, assessmentItemId };
        const versions = [];
        for (const variantId of ["A", "B", "C"]) {
          const owner = variantId === "C" ? f.otherTeacher : f.teacher;
          const author = variantId === "C" ? otherTeacher : teacher;
          const target = variantId === "C" ? m2 : m1;
          const scheme = await db.rubric.create({ data: {
            name: "Synthetic pilot " + assessmentItemId + " " + variantId,
            type: "assessment", instrumentKind: "marking_scheme", status: "Draft", ownerId: owner.id,
            criterionRows: { create: [
              { id: "Q1", name: "Q1", order: 0, maxPoints: 70 },
              { id: "Q2", name: "Q2", order: 1, maxPoints: 30 },
            ] },
          } });
          await db.rubric.update({ where: { id: scheme.id }, data: { status: "Active" } });
          const candidate = await service.prepare(author, { ...target, variantId, revision: 1,
            instrumentId: scheme.id, examMaximum: 100, mappings });
          const snapshot = await service.approve(reviewer, { token: candidate.token,
            expectedHash: candidate.snapshot.variantHash, moderationRef: "synthetic-pilot-" + assessmentItemId + "-" + variantId });
          const version = { variantId, variantHash: snapshot.variantHash };
          expect(snapshot.instrumentId).toBe(scheme.id);
          expect(snapshot.examMaximum).toBe(100);
          if (variantId !== "C") await service.permitOffering(reviewer, { ...m2, ...version });
          pilotHashes.push(snapshot.variantHash);
          versions.push(version);
        }
        const permitted = async (actor: AuthUser, target: typeof m1) =>
          (await service.workspace(actor, target)).papers.filter(p => p.permitted).map(p => p.variantId).sort();
        expect(await permitted(teacher, m1)).toEqual(["A", "B"]);
        expect(await permitted(otherTeacher, m2)).toEqual(["A", "B", "C"]);
        const shared = versions[0]!;
        const onlyM2 = versions[2]!;
        const assignmentInput = { expectedRevision: 0, reason: "Synthetic confirmed paper", evidenceRef: "synthetic-pilot-script" };
        await expect(service.assign(teacher, { ...m1, enrollmentId: f.enrolled.id, ...onlyM2, ...assignmentInput })).rejects.toBeInstanceOf(ExamVariantAccessError);
        expect((await service.workspace(teacher, m1)).roster.find(r => r.enrollmentId === f.enrolled.id)?.assignment).toBeNull();
        const assignedM1 = await service.assign(teacher, { ...m1, enrollmentId: f.enrolled.id, ...shared, ...assignmentInput });
        const assignedM2 = await service.assign(otherTeacher, { ...m2, enrollmentId: f.foreign.id, ...onlyM2, ...assignmentInput });
        pilotAssignments.push(assignedM1.id, assignedM2.id);
        expect((await service.resolve(teacher, { ...m1, enrollmentId: f.enrolled.id })).snapshot.variantHash).toBe(shared.variantHash);
        expect((await service.resolve(otherTeacher, { ...m2, enrollmentId: f.foreign.id })).snapshot.variantHash).toBe(onlyM2.variantHash);
        if (assessmentItemId === "pilot-final") {
          await expect(service.permitOffering(reviewer, { ...m2, variantId: "A", variantHash: pilotHashes[0]! })).rejects.toBeInstanceOf(ExamVariantConflictError);
        }
      }
      expect(new Set(pilotHashes).size).toBe(6);
      expect(new Set(pilotAssignments).size).toBe(4);
      const pilotItems = await db.courseSpecAssessmentItem.findMany({ where: { courseSpecId: f.spec.id,
        id: { in: ["pilot-midterm", "pilot-final"] } }, select: { id: true, weight: true }, orderBy: { id: "asc" } });
      expect(pilotItems).toEqual([{ id: "pilot-final", weight: 15 }, { id: "pilot-midterm", weight: 20 }]);
      expect(await db.assessmentResult.count({ where: { courseSpecId: f.spec.id, assessmentItemId: { in: ["pilot-midterm", "pilot-final"] } } })).toBe(0);
      await db.rubric.update({ where: { id: f.instrument.id }, data: { status: "Archived" } });
      expect((await service.resolve(teacher, resolve)).snapshot).toEqual(b.snapshot);
      await db.userRoleAssignment.delete({ where: { userId_roleId: { userId: f.reviewer.id, roleId: f.coordinatorRole.id } } });
      await expect(service.resolve(reviewer, resolve)).rejects.toBeInstanceOf(ExamVariantAccessError);
    } finally { await db.$disconnect(); }
  }, 90000);
});
