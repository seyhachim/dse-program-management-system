import { describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { prisma } from "../../core/db/prisma.ts";
import type { AuthUser } from "../../core/auth/token.ts";
import { LearningHubLessonContentSchema } from "@dse-pms/shared-types";
import { learningHubService } from "./learning-hub-service.ts";
import { PortalAccessError, PortalConflictError, PortalNotFoundError } from "./service.ts";

const enabled = process.env.LEARNING_HUB_DB_TESTS === "1";
const dbDescribe = enabled ? describe : describe.skip;

dbDescribe("Learning Hub multi-offering integration (disposable database only)", () => {
  test("shared version, atomic class publication, distinct schedules and enrollment records", async () => {
    const db = new URL(process.env.DATABASE_URL ?? "").pathname;
    if (!/_(ci|test)$/.test(db)) throw new Error("Refusing Learning Hub fixture outside a disposable CI/test database");
    const suffix = randomUUID();
    const programme = await prisma.programme.findFirstOrThrow();
    const course = await prisma.course.upsert({ where: { code: "WEF201" }, update: {},
      create: { code: "WEF201", title: "Synthetic web foundations", programmeId: programme.id } });
    const spec = await prisma.courseSpec.create({ data: { courseId: course.id,
      versionMajor: 100000 + (await prisma.courseSpec.count({ where: { courseId: course.id } })),
      reviewStatus: "Approved" } });
    const week = await prisma.courseSpecWeek.create({ data: { courseSpecId: spec.id, order: 0, week: 1, topic: "Synthetic HTML" } });
    const lecturerA = await prisma.user.create({ data: { name:"Synthetic A", email: "ilh-a-" + suffix + "@dse.invalid" } });
    const lecturerB = await prisma.user.create({ data: { name:"Synthetic B", email: "ilh-b-" + suffix + "@dse.invalid" } });
    const offerings = await Promise.all([lecturerA, lecturerB].map((lecturer,i) => prisma.offering.create({ data: {
      courseId: course.id, courseSpecId: spec.id, lecturerId: lecturer.id, term:"ilh-" + suffix, sectionCode:"S" + i, status:"Active", capacity:10,
    } })));
    const a = offerings[0]!, b = offerings[1]!;
    const students = await Promise.all(offerings.map(async (o,i) => {
      const user = await prisma.user.create({ data:{ name:"Synthetic student " + i, email: "ilh-student-" + i + "-" + suffix + "@dse.invalid" } });
      const student = await prisma.student.create({ data:{ name:user.name, email:user.email, userId:user.id, status:"Active" } });
      const enrollment = await prisma.enrollment.create({data:{offeringId:o.id, studentId:student.id}});
      return { user, student, enrollment };
    }));
    const studentA = students[0]!, studentB = students[1]!;
    const authA: AuthUser = {id:lecturerA.id,email:lecturerA.email,roles:["lecturer"],programmeRoles:[{role:"lecturer",programmeId:course.programmeId}]};
    const admin: AuthUser = {id:lecturerA.id,email:lecturerA.email,roles:["admin"],programmeRoles:[{role:"admin",programmeId:null}]};
    const previous = process.env.LEARNING_HUB_PILOT_OFFERING_ID;
    process.env.LEARNING_HUB_PILOT_OFFERING_ID = a.id + "," + b.id;
    try {
      const content = LearningHubLessonContentSchema.parse({ title:"Synthetic content", preparation:"Prepare", inClass:"Apply", task:"Reflect", starter:{html:"<p>Hi</p>",css:"",js:""},
        questions:Array.from({length:5},(_,i)=>({prompt:"Question "+i,options:["A","B","C","D"],correct:0,concept:"Concept "+i,explanation:"Synthetic"})) });
      const library = await learningHubService.createLibraryVersion(authA,a.id,{weekId:week.id,expectedVersion:0,reviewed:true,content});
      const now = Date.now();
      const iso = (delta:number) => new Date(now+delta).toISOString();
      const targetA = {offeringId:a.id,weekId:week.id,expectedVersion:0,schedule:{opensAt:iso(-60000),readinessDueAt:iso(3600000),practiceDueAt:iso(7200000)}};
      const targetB = {offeringId:b.id,weekId:week.id,expectedVersion:0,schedule:{opensAt:iso(3600000),readinessDueAt:iso(7200000),practiceDueAt:iso(10800000)}};
      const input = {libraryVersionId:library.id,reviewed:true as const,targets:[targetA,targetB]};
      expect((await learningHubService.staffIndex(authA,a.id)).targets.map((t)=>t.offeringId)).toEqual([a.id]);
      await expect(learningHubService.publishBatch(authA,a.id,input)).rejects.toBeInstanceOf(PortalAccessError);
      await expect(learningHubService.publishBatch(admin,a.id,{...input,targets:[targetA,{...targetB,expectedVersion:1}]})).rejects.toBeInstanceOf(PortalConflictError);
      expect(await prisma.learningHubLesson.count({where:{libraryVersionId:library.id}})).toBe(0);
      const publications = await learningHubService.publishBatch(admin,a.id,input);
      const first=publications[0]!, second=publications[1]!;
      expect(first.id).not.toBe(second.id);
      expect(first.libraryVersionId).toBe(second.libraryVersionId);
      expect(first.schedule?.opensAt).not.toBe(second.schedule?.opensAt);
      const visibleA=await learningHubService.studentWeek(studentA.user.id,a.id,week.id);
      expect(visibleA.lesson?.id).toBe(first.id);
      expect(visibleA.lesson?.content.questions[0]).not.toHaveProperty("correct");
      expect((await learningHubService.studentWeek(studentB.user.id,b.id,week.id)).lesson).toBeNull();
      await expect(learningHubService.studentWeek(studentA.user.id,b.id,week.id)).rejects.toBeInstanceOf(PortalNotFoundError);
      await expect(learningHubService.readiness(studentB.user.id,b.id,second.id,{answers:[0,0,0,0,0],note:""})).rejects.toBeInstanceOf(PortalConflictError);
      await expect(learningHubService.readiness(studentA.user.id,a.id,second.id,{answers:[0,0,0,0,0],note:""})).rejects.toBeInstanceOf(PortalNotFoundError);
      await expect(learningHubService.publishBatch(admin,a.id,{...input,targets:[{...targetA,expectedVersion:1}]})).rejects.toBeInstanceOf(PortalConflictError);
      expect((await learningHubService.readiness(studentA.user.id,a.id,first.id,{answers:[0,0,0,0,0],note:""})).score).toBe(5);
      expect((await learningHubService.readiness(studentA.user.id,a.id,first.id,{answers:[0,0,0,0,0],note:""})).score).toBe(5);
      await expect(learningHubService.readiness(studentA.user.id,a.id,first.id,{answers:[1,0,0,0,0],note:""})).rejects.toBeInstanceOf(PortalConflictError);
      const submission=await learningHubService.submit(studentA.user.id,a.id,first.id,{html:"<p>Done</p>",css:"",js:"",reflection:"Synthetic"});
      expect((await learningHubService.submit(studentA.user.id,a.id,first.id,{html:"<p>Done</p>",css:"",js:"",reflection:"Synthetic"})).id).toBe(submission.id);
      await expect(learningHubService.submit(studentA.user.id,a.id,first.id,{html:"<p>Changed</p>",css:"",js:"",reflection:"Synthetic"})).rejects.toBeInstanceOf(PortalConflictError);
      await learningHubService.feedback(authA,a.id,submission.id,{text:"Good practice"});
      expect((await learningHubService.staffRoster(admin,a.id,first.id)).rows[0]?.submission?.feedback).toBe("Good practice");
      expect((await learningHubService.staffRoster(admin,b.id,second.id)).rows[0]?.readiness).toBeNull();
      await expect(learningHubService.staffRoster(authA,b.id,second.id)).rejects.toBeInstanceOf(PortalAccessError);
      await expect((async () => await prisma.learningHubLibraryVersion.update({where:{id:library.id},data:{content:{changed:true}}}))()).rejects.toThrow("Learning Hub published records are immutable");
      await expect((async () => await prisma.learningHubReadiness.create({data:{lessonId:second.id,enrollmentId:studentA.enrollment.id,studentId:studentA.student.id,answers:[0,0,0,0,0],score:5,note:""}}))()).rejects.toThrow("Learning Hub enrollment or version is invalid");
    } finally {
      if (previous === undefined) delete process.env.LEARNING_HUB_PILOT_OFFERING_ID;
      else process.env.LEARNING_HUB_PILOT_OFFERING_ID = previous;
      // Append-only fixture retained in disposable test database, never delete protected records.
    }
  }, 30000);
});
