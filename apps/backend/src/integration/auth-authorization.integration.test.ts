import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import type { Express } from "express";
import { createApp } from "../core/app.ts";
import { prisma } from "../core/db/prisma.ts";
import {
  signToken,
  type AuthUser,
  type Role,
} from "../core/auth/token.ts";

const runIntegration = process.env.BACKEND_INTEGRATION_TESTS === "1";
const integrationDescribe = runIntegration ? describe : describe.skip;

const TEST_SECRET = "issue-130-integration-secret-at-least-32-characters";

type SeededContext = {
  users: {
    admin: AuthUser;
    lecturer: AuthUser;
    coLecturer: AuthUser;
    coordinator: AuthUser;
    secretary: AuthUser;
    qaReviewer: AuthUser;
    student: AuthUser;
  };
  courses: {
    cs101: { id: string };
    cs201: { id: string };
  };
  cs101SpecId: string;
  curriculum: {
    draftVersionId: string;
    approvedVersionId: string;
    draftPlacementId: string;
  };
};

type HttpResult = {
  status: number;
  body: unknown;
};

integrationDescribe("backend integration authorization boundaries", () => {
  let appServer: Server;
  let jwksServer: Server;
  let baseUrl = "";
  let context: SeededContext;
  let unprovisionedSupabaseToken = "";

  beforeAll(async () => {
    process.env.AUTH_MODE = "dev";
    process.env.JWT_SECRET = TEST_SECRET;

    context = await loadSeededContext();

    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const publicJwk = await exportJWK(publicKey);
    publicJwk.kid = "issue-130-integration-key";
    publicJwk.alg = "RS256";
    publicJwk.use = "sig";

    jwksServer = createServer((_req, res) => {
      res.statusCode = 200;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ keys: [publicJwk] }));
    });
    jwksServer.listen(0, "127.0.0.1");
    await once(jwksServer, "listening");
    const jwksAddress = jwksServer.address() as AddressInfo;
    process.env.SUPABASE_JWKS_URL = `http://127.0.0.1:${jwksAddress.port}/auth/v1/.well-known/jwks.json`;

    unprovisionedSupabaseToken = await new SignJWT({
      email: "issue-130-unprovisioned@dse.invalid",
    })
      .setProtectedHeader({ alg: "RS256", kid: publicJwk.kid })
      .setSubject("issue-130-unprovisioned-auth-id")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);

    const app: Express = createApp();
    appServer = app.listen(0, "127.0.0.1");
    await once(appServer, "listening");
    const appAddress = appServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${appAddress.port}`;
  });

  afterAll(async () => {
    process.env.AUTH_MODE = "dev";
    await Promise.all([
      closeServer(appServer),
      closeServer(jwksServer),
    ]);
    await prisma.$disconnect();
  });

  test("existing offering adoption requires authorization and matching published context", async () => {
    const offering = await prisma.offering.create({
      data: { courseId: context.courses.cs101.id, term: `adoption-auth-${crypto.randomUUID()}`, sectionCode: "A", status: "Planned" },
    });
    const path = `/api/offerings/curriculum-bound/${offering.id}/adopt`;
    const body = {
      curriculumCourseId: context.curriculum.draftPlacementId,
      courseSpecId: context.cs101SpecId,
      reason: "Synthetic authorization check",
    };
    try {
      expect((await request(path, { method: "POST", body })).status).toBe(401);
      for (const actor of [context.users.student, context.users.lecturer]) {
        expect((await request(path, { method: "POST", token: signToken(actor), body })).status).toBe(403);
      }
      const outsideProgramme = {
        ...context.users.coordinator,
        programmeRoles: [{ role: "program_coordinator" as const, programmeId: "other-programme" }],
      };
      expect((await request(path, { method: "POST", token: signToken(outsideProgramme), body })).status).toBe(403);
      expect((await request(path, { method: "POST", token: signToken(context.users.coordinator), body })).status).toBe(400);
      expect((await request(path, { method: "POST", token: signToken(context.users.admin), body: { ...body, status: "Active" } })).status).toBe(400);
      const after = await prisma.offering.findUniqueOrThrow({ where: { id: offering.id } });
      expect(after.courseSpecId).toBeNull();
      expect(after.status).toBe("Planned");
    } finally {
      await prisma.offering.delete({ where: { id: offering.id } });
    }
  });

  test("curriculum competency framework and map routes enforce programme authorization", async () => {
    const lecturerToken = signToken(context.users.lecturer);
    const coordinatorToken = signToken(context.users.coordinator);

    const deniedRead = await request("/api/programme/competency-frameworks/programmes/dse", {
      token: lecturerToken,
    });
    expect(deniedRead.status).toBe(403);

    const allowedRead = await request("/api/programme/competency-frameworks/programmes/dse", {
      token: coordinatorToken,
    });
    expect(allowedRead.status).toBe(200);

    const deniedCreate = await request("/api/programme/competency-frameworks/programmes/dse", {
      method: "POST",
      token: lecturerToken,
      body: { code: "integration-framework", name: "Integration Framework", changeNote: "" },
    });
    expect(deniedCreate.status).toBe(403);

    const created = await request("/api/programme/competency-frameworks/programmes/dse", {
      method: "POST",
      token: coordinatorToken,
      body: {
        code: `integration-framework-${crypto.randomUUID().slice(0, 8)}`,
        name: "Integration Framework",
        changeNote: "Authorization smoke",
      },
    });
    expect(created.status).toBe(201);
    const createdBody = created.body as {
      frameworkVersionId?: string;
      competencies?: Array<{ id: string }>;
    };
    const frameworkVersionId = createdBody.frameworkVersionId;
    const competencyId = createdBody.competencies?.[0]?.id;
    expect(frameworkVersionId).toBeTruthy();
    expect(competencyId).toBeTruthy();

    const deniedBind = await request(
      `/api/programme/curricula/versions/${context.curriculum.draftVersionId}/competency-framework`,
      { method: "PUT", token: lecturerToken, body: { frameworkVersionId } },
    );
    expect(deniedBind.status).toBe(403);

    const allowedBind = await request(
      `/api/programme/curricula/versions/${context.curriculum.draftVersionId}/competency-framework`,
      { method: "PUT", token: coordinatorToken, body: { frameworkVersionId } },
    );
    expect(allowedBind.status).toBe(200);

    const mapPath =
      `/api/programme/curricula/versions/${context.curriculum.draftVersionId}/competency-map`;
    for (const actor of [
      context.users.admin,
      context.users.coordinator,
      context.users.secretary,
      context.users.qaReviewer,
    ]) {
      const response = await request(mapPath, {
        token: signToken(actor),
      });
      expect(response.status).toBe(200);
    }

    for (const actor of [context.users.lecturer, context.users.student]) {
      const response = await request(mapPath, {
        token: signToken(actor),
      });
      expect(response.status).toBe(403);
    }

    const mappingPath =
      `${mapPath}/courses/${context.curriculum.draftPlacementId}/competencies/${competencyId}`;

    const deniedMapWrite = await request(mappingPath, {
      method: "PUT",
      token: lecturerToken,
      body: {
        teachLevel: "Basic",
        useLevel: "Intermediate",
        assessLevel: "Advanced",
      },
    });
    expect(deniedMapWrite.status).toBe(403);

    const allowedMapWrite = await request(mappingPath, {
      method: "PUT",
      token: coordinatorToken,
      body: {
        teachLevel: "Basic",
        useLevel: "Intermediate",
        assessLevel: "Advanced",
      },
    });
    expect(allowedMapWrite.status).toBe(200);
    expect(
      (
        allowedMapWrite.body as {
          courses?: Array<{
            mappings?: Array<{ assessLevel?: string }>;
          }>;
        }
      ).courses?.[0]?.mappings?.[0]?.assessLevel,
    ).toBe("Advanced");

    for (const actor of [
      context.users.secretary,
      context.users.qaReviewer,
      context.users.student,
    ]) {
      const response = await request(mappingPath, {
        method: "PUT",
        token: signToken(actor),
        body: { teachLevel: "Basic" },
      });
      expect(response.status).toBe(403);
    }

    const crossProgrammeCoordinator: AuthUser = {
      ...context.users.coordinator,
      programmeRoles: [
        { role: "program_coordinator", programmeId: "other-programme" },
      ],
    };
    expect(
      (
        await request(mapPath, {
          token: signToken(crossProgrammeCoordinator),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(mappingPath, {
          method: "PUT",
          token: signToken(crossProgrammeCoordinator),
          body: { teachLevel: "Basic" },
        })
      ).status,
    ).toBe(403);
  });

  test("institutional policy register rejects unauthorized access and keeps restricted metadata out of public rubric responses", async () => {
    const programmeId = "policy-test-" + crypto.randomUUID();
    await prisma.programme.create({data: {id: programmeId, code: programmeId, name: "Synthetic QA test programme"}});
    const root = "/api/rubrics/institutional-policies/" + programmeId;
    const scope = (actor: AuthUser, role: Role, id: string): string => signToken({
      ...actor, roles: [role], programmeRoles: [{role, programmeId: id}],
    });
    const admin = signToken(context.users.admin);
    const coordinator = scope(context.users.coordinator, "program_coordinator", programmeId);
    const lecturer = scope(context.users.lecturer, "lecturer", programmeId);
    const outsider = scope(context.users.lecturer, "lecturer", "dse");
    const otherCoordinator = scope(context.users.coordinator, "program_coordinator", "dse");
    const student = scope(context.users.student, "student", programmeId);
    const marker = "SYNTHETIC_INTERNAL_POLICY_" + crypto.randomUUID();
    const data = {topic:"obe", expectedRevision:0, title:marker, institutionalOwner:"Synthetic office",
      version:"1", effectiveDate:null, locator:"Section 1", modules:"Assessment", status:"pending"};
    expect((await request(root)).status).toBe(401);
    for (const token of [outsider, otherCoordinator, student]) {
      expect((await request(root,{token})).status).toBe(403);
      expect((await request(root,{method:"POST",token,body:data})).status).toBe(403);
    }
    expect((await request(root,{method:"POST",token:lecturer,body:data})).status).toBe(403);
    expect((await request(root,{method:"POST",token:coordinator,body:{...data, sourceUrl:"https://example.invalid"}})).status).toBe(400);
    const created = await request(root,{method:"POST",token:coordinator,body:data});
    expect(created.status).toBe(201);
    const id = (created.body as {id:string}).id;
    const pending = await request(root,{token:lecturer});
    expect(pending.status).toBe(200);
    expect(JSON.stringify(pending.body)).not.toContain(marker);
    expect((await request(root+"/history/obe",{token:lecturer})).status).toBe(403);
    expect((await request(root+"/history/obe",{token:admin})).status).toBe(200);
    expect((await request(root,{method:"POST",token:coordinator,body:{...data,expectedRevision:1,status:"verified"}})).status).toBe(201);
    const verified = await fetch(baseUrl+root,{headers:{Authorization:"Bearer "+lecturer}});
    expect(verified.status).toBe(200);
    expect(verified.headers.get("cache-control")).toBe("private, no-store");
    expect(await verified.text()).toContain(marker);
    expect((await request(root,{method:"POST",token:coordinator,body:data})).status).toBe(409);
    const publicResponse = await request("/api/rubrics/public/"+id);
    expect(publicResponse.status).toBe(404);
    expect(JSON.stringify(publicResponse.body)).not.toContain(marker);
    const anonymous = await request(root);
    expect(anonymous.status).toBe(401);
    expect(JSON.stringify(anonymous.body)).not.toContain(marker);
    expect((await request(root,{method:"POST",token:coordinator,body:{...data,expectedRevision:2,status:"archived"}})).status).toBe(201);
    const archived = await request(root,{token:lecturer});
    expect(archived.status).toBe(200);
    expect(JSON.stringify(archived.body)).not.toContain(marker);
    const history = await request(root+"/history/obe",{token:coordinator});
    expect(history.status).toBe(200);
    expect((history.body as Array<{revision:number}>).map(r=>r.revision)).toEqual([3,2,1]);
  });

  test("missing, invalid, and expired bearer tokens return 401", async () => {
    const missing = await request("/api/courses");
    expect(missing.status).toBe(401);
    expect(errorMessage(missing.body)).toContain("Authorization");

    const invalid = await request("/api/courses", {
      token: "not-a-valid-jwt",
    });
    expect(invalid.status).toBe(401);
    expect(errorMessage(invalid.body)).toContain("Invalid or expired token");

    const expiredToken = signToken(context.users.lecturer, -1);
    const expired = await request("/api/courses", { token: expiredToken });
    expect(expired.status).toBe(401);
    expect(errorMessage(expired.body)).toContain("Invalid or expired token");
  });

  test("a valid Supabase identity without a provisioned PMS account returns 403", async () => {
    process.env.AUTH_MODE = "supabase";
    try {
      const response = await request("/api/courses", {
        token: unprovisionedSupabaseToken,
      });
      expect(response.status).toBe(403);
      expect(errorMessage(response.body)).toContain("No account provisioned");
    } finally {
      process.env.AUTH_MODE = "dev";
    }
  });

  test("a lecturer cannot read or mutate another lecturer's restricted course", async () => {
    const lecturerToken = signToken(context.users.lecturer);

    const read = await request(`/api/courses/${context.courses.cs201.id}`, {
      token: lecturerToken,
    });
    expect(read.status).toBe(403);
    expect(errorMessage(read.body)).toContain("only access your own courses");

    const mutate = await request(
      `/api/courses/${context.courses.cs201.id}/spec/courseInfo`,
      {
        method: "PUT",
        token: lecturerToken,
        body: {},
      },
    );
    expect(mutate.status).toBe(403);
    expect(errorMessage(mutate.body)).toContain("only access your own courses");
  });

  test("assigned primary and co-lecturers can read the offered course", async () => {
    for (const actor of [context.users.lecturer, context.users.coLecturer]) {
      const response = await request(`/api/courses/${context.courses.cs101.id}`, {
        token: signToken(actor),
      });
      expect(response.status).toBe(200);
      expect((response.body as { id?: string }).id).toBe(context.courses.cs101.id);
    }
  });

  test("CourseSpec competency evidence stays course-scoped without granting lecturers programme-map access", async () => {
    const lecturerToken = signToken(context.users.lecturer);

    const ownCourse = await request(
      `/api/courses/${context.courses.cs101.id}/spec/competency-evidence`,
      { token: lecturerToken },
    );
    expect(ownCourse.status).toBe(200);

    const otherCourse = await request(
      `/api/courses/${context.courses.cs201.id}/spec/competency-evidence`,
      { token: lecturerToken },
    );
    expect(otherCourse.status).toBe(403);
    expect(errorMessage(otherCourse.body)).toContain("only access your own courses");

    const programmeMap = await request(
      `/api/programme/curricula/versions/${context.curriculum.draftVersionId}/competency-map`,
      { token: lecturerToken },
    );
    expect(programmeMap.status).toBe(403);
  });

  test("submitted and approved course specifications reject ordinary lecturer edits", async () => {
    const original = await prisma.courseSpec.findUniqueOrThrow({
      where: { id: context.cs101SpecId },
      select: { reviewStatus: true },
    });

    try {
      for (const reviewStatus of ["Submitted", "Approved"] as const) {
        await prisma.courseSpec.update({
          where: { id: context.cs101SpecId },
          data: { reviewStatus },
        });

        const response = await request(
          `/api/courses/${context.courses.cs101.id}/spec/courseInfo`,
          {
            method: "PUT",
            token: signToken(context.users.lecturer),
            body: {},
          },
        );
        expect(response.status).toBe(409);
        expect(errorMessage(response.body)).toContain("locked");
      }
    } finally {
      await prisma.courseSpec.update({
        where: { id: context.cs101SpecId },
        data: { reviewStatus: original.reviewStatus },
      });
    }
  });

  test("students cannot perform protected academic mutations or read result-correction audit data", async () => {
    const token = signToken(context.users.student);
    const response = await request("/api/courses", {
      method: "POST",
      token,
      body: {},
    });
    expect(response.status).toBe(403);
    expect(errorMessage(response.body)).toContain("courses:manage");

    const targetId = "8da4e4dd-e41c-42ab-bbad-d36d001ab077";
    const history = await request(`/api/student-portal/manage/results/${targetId}/corrections`, { token });
    expect(history.status).toBe(403);
    expect(errorMessage(history.body)).toContain("courses:write");

    const workspace = await request(`/api/student-portal/manage/results/corrections/${targetId}`, { token });
    expect(workspace.status).toBe(403);
    expect(errorMessage(workspace.body)).toContain("courses:write");

    const correction = await request("/api/student-portal/manage/results/correct", {
      method: "POST",
      token,
      body: {
        assessmentResultId: targetId,
        score: 80,
        maxScore: 100,
        feedback: "Unauthorized",
        reason: "Unauthorized",
        expectedUpdatedAt: "2026-08-17T12:00:00.000Z",
      },
    });
    expect(correction.status).toBe(403);
    expect(errorMessage(correction.body)).toContain("courses:write");
  });

  test("QA reviewers can read QA knowledge but cannot edit academic course content", async () => {
    const token = signToken(context.users.qaReviewer);

    const qaRead = await request("/api/qa/knowledge", { token });
    expect(qaRead.status).toBe(200);

    const academicWrite = await request(
      `/api/courses/${context.courses.cs101.id}/spec/courseInfo`,
      { method: "PUT", token, body: {} },
    );
    expect(academicWrite.status).toBe(403);
    expect(errorMessage(academicWrite.body)).toContain("courses:write");
  });

  test("programme secretaries cannot perform coordinator-only course decisions", async () => {
    const response = await request("/api/courses", {
      method: "POST",
      token: signToken(context.users.secretary),
      body: {},
    });
    expect(response.status).toBe(403);
    expect(errorMessage(response.body)).toContain("courses:manage");
  });

  test("programme coordinators retain programme-wide course access", async () => {
    const response = await request(`/api/courses/${context.courses.cs201.id}`, {
      token: signToken(context.users.coordinator),
    });
    expect(response.status).toBe(200);
    expect((response.body as { id?: string }).id).toBe(context.courses.cs201.id);
  });

  test("curriculum import preview and apply require programme writer scope", async () => {
    const probeBody = {
      fileName: "authorization-probe.json",
      jsonText: "{}",
      decisions: [],
    };
    const endpoints = [
      `/api/programme/curricula/versions/${context.curriculum.draftVersionId}/import-json/preview`,
      `/api/programme/curricula/versions/${context.curriculum.draftVersionId}/import-json/apply`,
    ];

    for (const actor of [context.users.admin, context.users.coordinator]) {
      for (const endpoint of endpoints) {
        const response = await request(endpoint, {
          method: "POST",
          token: signToken(actor),
          body: probeBody,
        });
        expect(response.status).toBe(400);
        expect(errorMessage(response.body)).toContain("dse-curriculum-v1");
      }
    }

    for (const actor of [
      context.users.secretary,
      context.users.lecturer,
      context.users.qaReviewer,
      context.users.student,
    ]) {
      for (const endpoint of endpoints) {
        const response = await request(endpoint, {
          method: "POST",
          token: signToken(actor),
          body: probeBody,
        });
        expect(response.status).toBe(403);
      }
    }

    const crossProgrammeCoordinator: AuthUser = {
      ...context.users.coordinator,
      programmeRoles: [
        { role: "program_coordinator", programmeId: "other-programme" },
      ],
    };
    for (const endpoint of endpoints) {
      const response = await request(endpoint, {
        method: "POST",
        token: signToken(crossProgrammeCoordinator),
        body: probeBody,
      });
      expect(response.status).toBe(403);
      expect(errorMessage(response.body)).toContain("No curriculum import access");
    }
  });

  test("curriculum export is server-locked for Draft and permitted for published versions", async () => {
    const draftExport = await request(
      `/api/programme/curricula/versions/${context.curriculum.draftVersionId}/artifact/export`,
      { token: signToken(context.users.coordinator) },
    );
    expect(draftExport.status).toBe(409);
    expect(errorMessage(draftExport.body)).toContain("unavailable while version status is Draft");

    for (const actor of [
      context.users.admin,
      context.users.coordinator,
      context.users.secretary,
      context.users.qaReviewer,
    ]) {
      const response = await request(
        `/api/programme/curricula/versions/${context.curriculum.approvedVersionId}/artifact/export`,
        { token: signToken(actor) },
      );
      expect(response.status).toBe(200);
    }

    for (const actor of [context.users.lecturer, context.users.student]) {
      const response = await request(
        `/api/programme/curricula/versions/${context.curriculum.approvedVersionId}/artifact/export`,
        { token: signToken(actor) },
      );
      expect(response.status).toBe(403);
    }
  });

  test("enrollment placement correction is programme-managed and preserves Enrollment identity", async () => {
    const suffix = crypto.randomUUID();
    const term = `issue1243-auth-${suffix}`;
    const [source, target] = await Promise.all([
      prisma.offering.create({
        data: {
          courseId: context.courses.cs101.id,
          lecturerId: context.users.lecturer.id,
          term,
          sectionCode: "I1243-A",
          capacity: 10,
          status: "Planned",
          semester: "First",
          programmeYear: 3,
        },
      }),
      prisma.offering.create({
        data: {
          courseId: context.courses.cs101.id,
          lecturerId: context.users.lecturer.id,
          term,
          sectionCode: "I1243-B",
          capacity: 10,
          status: "Planned",
          semester: "First",
          programmeYear: 3,
        },
      }),
    ]);
    const student = await prisma.student.create({
      data: {
        name: "Issue 1243 Integration Student",
        email: `issue1243-integration-${suffix}@dse.invalid`,
        studentId: `I1243-${suffix}`,
        status: "Active",
      },
    });
    const enrollment = await prisma.enrollment.create({
      data: { offeringId: source.id, studentId: student.id },
    });
    const path = `/api/offerings/${source.id}/enrollments/${student.id}/move`;
    const body = {
      targetOfferingId: target.id,
      reason: "Correct current class section",
    };

    const lecturerDenied = await request(path, {
      method: "POST",
      token: signToken(context.users.lecturer),
      body,
    });
    expect(lecturerDenied.status).toBe(403);

    const coordinatorAllowed = await request(path, {
      method: "POST",
      token: signToken(context.users.coordinator),
      body,
    });
    expect(coordinatorAllowed.status).toBe(200);

    const stored = await prisma.enrollment.findUniqueOrThrow({
      where: { id: enrollment.id },
    });
    expect(stored.id).toBe(enrollment.id);
    expect(stored.offeringId).toBe(target.id);
    expect(stored.studentId).toBe(student.id);

    const corrections = await prisma.enrollmentPlacementCorrection.findMany({
      where: { enrollmentId: enrollment.id },
    });
    expect(corrections).toHaveLength(1);
    expect(corrections[0]).toMatchObject({
      enrollmentId: enrollment.id,
      studentId: student.id,
      fromOfferingId: source.id,
      toOfferingId: target.id,
      correctedById: context.users.coordinator.id,
      reason: "Correct current class section",
    });
  });

  test("student semester notes enforce teaching-team and programme permissions", async () => {
    const offering = await prisma.offering.create({
      data: {
        courseId: context.courses.cs101.id,
        lecturerId: context.users.lecturer.id,
        term: `semester-note-auth-${crypto.randomUUID()}`,
        sectionCode: "A", status: "Planned",
      },
    });
    try {
      const path = `/api/offerings/${offering.id}/attendance/semester-notes`;
      const allowedLecturer = await request(path, { token: signToken(context.users.lecturer) });
      expect(allowedLecturer.status).toBe(200);
      expect(allowedLecturer.body).toEqual([]);

      const allowedCoordinator = await request(path, { token: signToken(context.users.coordinator) });
      expect(allowedCoordinator.status).toBe(200);

      for (const user of [context.users.student, context.users.coLecturer, context.users.secretary]) {
        const denied = await request(path, { token: signToken(user) });
        expect(denied.status).toBe(403);
        const deniedWrite = await request(`${path}/11111111-1111-4111-8111-111111111111`, {
          token: signToken(user), method: "PUT", body: { note: "Should not save", expectedVersion: 0 },
        });
        expect(deniedWrite.status).toBe(403);
      }

      const invalidNote = await request(`${path}/11111111-1111-4111-8111-111111111111`, {
        token: signToken(context.users.lecturer),
        method: "PUT", body: { note: "x".repeat(1001), expectedVersion: 0 },
      });
      expect(invalidNote.status).toBe(400);
      const wrongStudent = await request(`${path}/11111111-1111-4111-8111-111111111111`, {
        token: signToken(context.users.lecturer),
        method: "PUT", body: { note: "No enrollment", expectedVersion: 0 },
      });
      expect(wrongStudent.status).toBe(404);
    } finally {
      await prisma.offering.delete({ where: { id: offering.id } });
    }
  });

  async function request(
    path: string,
    options: {
      method?: string;
      token?: string;
      body?: unknown;
    } = {},
  ): Promise<HttpResult> {
    const headers = new Headers();
    if (options.token) headers.set("authorization", `Bearer ${options.token}`);
    if (options.body !== undefined) headers.set("content-type", "application/json");

    const response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });

    const text = await response.text();
    return {
      status: response.status,
      body: text ? JSON.parse(text) : null,
    };
  }
});

async function loadSeededContext(): Promise<SeededContext> {
  const [
    admin,
    lecturer,
    coLecturer,
    coordinator,
    secretary,
    qaReviewer,
    student,
    cs101,
    cs201,
  ] = await Promise.all([
    loadAuthUser("admin@dse.dev"),
    loadAuthUser("lecturer@dse.dev"),
    loadAuthUser("hopper.lecturer@dse.dev"),
    loadAuthUser("coordinator@dse.dev"),
    loadAuthUser("secretary@dse.dev"),
    loadAuthUser("qa@dse.dev"),
    loadAuthUser("student@dse.dev"),
    prisma.course.findUniqueOrThrow({ where: { code: "CS101" }, select: { id: true } }),
    prisma.course.findUniqueOrThrow({ where: { code: "CS201" }, select: { id: true } }),
  ]);

  const cs101Spec = await prisma.courseSpec.findFirstOrThrow({
    where: { courseId: cs101.id },
    orderBy: [{ versionMajor: "desc" }, { versionMinor: "desc" }],
    select: { id: true },
  });

  const token = crypto.randomUUID().slice(0, 8);
  const curriculum = await prisma.programmeCurriculum.create({
    data: {
      programmeId: "dse",
      code: `AUTH-${token}`,
      name: `Authorization Curriculum ${token}`,
    },
    select: { id: true },
  });
  const [draftVersion, approvedVersion] = await Promise.all([
    prisma.programmeCurriculumVersion.create({
      data: {
        curriculumId: curriculum.id,
        versionMajor: 1,
        versionMinor: 0,
        status: "Draft",
        cohortLabel: "Authorization draft",
        academicYear: "2026",
        createdById: coordinator.id,
      },
      select: { id: true },
    }),
    prisma.programmeCurriculumVersion.create({
      data: {
        curriculumId: curriculum.id,
        versionMajor: 1,
        versionMinor: 1,
        status: "Approved",
        cohortLabel: "Authorization approved",
        academicYear: "2026",
        approvedAt: new Date(),
        createdById: coordinator.id,
      },
      select: { id: true },
    }),
  ]);

  const draftPlacement = await prisma.programmeCurriculumCourse.create({
    data: {
      curriculumVersionId: draftVersion.id,
      courseId: cs101.id,
      yearLevel: 1,
      semester: "First",
      creditsSnapshot: 3,
      courseTypeSnapshot: "Core",
      sortOrder: 0,
    },
    select: { id: true },
  });

  return {
    users: { admin, lecturer, coLecturer, coordinator, secretary, qaReviewer, student },
    courses: { cs101, cs201 },
    cs101SpecId: cs101Spec.id,
    curriculum: {
      draftVersionId: draftVersion.id,
      approvedVersionId: approvedVersion.id,
      draftPlacementId: draftPlacement.id,
    },
  };
}

async function loadAuthUser(email: string): Promise<AuthUser> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { email },
    include: { roleAssignments: { include: { role: true } } },
  });

  const roles = user.roleAssignments.map((assignment) => assignment.role.slug as Role);
  if (roles.length === 0) throw new Error(`Seeded integration user ${email} has no roles`);

  return {
    id: user.id,
    email: user.email,
    roles,
    programmeRoles: user.roleAssignments.map((assignment) => ({
      role: assignment.role.slug as Role,
      programmeId: assignment.programmeId,
    })),
  };
}

function errorMessage(body: unknown): string {
  if (body && typeof body === "object" && "error" in body) {
    return String((body as { error: unknown }).error);
  }
  return "";
}

async function closeServer(server: Server | undefined): Promise<void> {
  if (!server?.listening) return;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
