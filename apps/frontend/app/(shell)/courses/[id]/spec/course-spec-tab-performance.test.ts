import { describe, expect, test } from "bun:test";
import { buildCourseDocument } from "./course-document-model";
import { emptyWeek } from "./weekly-plan-model";
import type { CourseInfoForm } from "./course-info-section";

const specClientPath = new URL("./spec-client.tsx", import.meta.url);
const cachedEditorPath = new URL("./course-spec-cached-editor.tsx", import.meta.url);
const gatewayPath = new URL("./course-spec-client-gateway.tsx", import.meta.url);
const versionHistoryPath = new URL("./version-history-bar.tsx", import.meta.url);
const readOnlyClientPath = new URL("./read-only-spec-client.tsx", import.meta.url);
const overviewPath = new URL("./overview-tab.tsx", import.meta.url);
const teachingLearningWorkspacePath = new URL(
  "./teaching-learning/teaching-learning-workspace.tsx",
  import.meta.url,
);
const courseSpecApiPath = new URL("../../../../../lib/course-spec.ts", import.meta.url);
const teachingLearningApiPath = new URL(
  "../../../../../lib/teaching-learning.ts",
  import.meta.url,
);
const methodsApiPath = new URL("../../../../../lib/methods.ts", import.meta.url);

describe("Course Specification tab data reuse", () => {
  test("keeps editable and read-only tab changes inside browser history", async () => {
    const [editable, readOnly] = await Promise.all([
      Bun.file(specClientPath).text(),
      Bun.file(readOnlyClientPath).text(),
    ]);

    for (const source of [editable, readOnly]) {
      expect(source).toContain("window.history.replaceState");
      expect(source).not.toContain("useRouter");
      expect(source).not.toContain("router.replace(");
    }
  });

  test("uses the shared protected query cache instead of indefinite CourseSpec promise caches", async () => {
    const [courseSpecApi, teachingLearningApi, cachedEditor, gateway, versionHistory] =
      await Promise.all([
        Bun.file(courseSpecApiPath).text(),
        Bun.file(teachingLearningApiPath).text(),
        Bun.file(cachedEditorPath).text(),
        Bun.file(gatewayPath).text(),
        Bun.file(versionHistoryPath).text(),
      ]);

    expect(courseSpecApi).not.toContain("courseSpecReadCache");
    expect(teachingLearningApi).not.toContain("profileReadCache");
    expect(teachingLearningApi).toContain("profileValueCache");
    expect(teachingLearningApi).toContain("getCached(courseId: string)");

    expect(cachedEditor).toContain("courseSpecAuthoringQueryKey");
    expect(cachedEditor).toContain("COURSE_SPEC_STALE_MS.draft");
    expect(cachedEditor).toContain("setPinnedEditor");
    expect(cachedEditor).toContain("onInputCapture");
    expect(gateway).toContain("courseSpecCoreQueryKey");
    expect(gateway).toContain("ResolvedCourseSpecClient");
    expect(gateway).toContain("useState(initialStatus)");
    expect(versionHistory).toContain("courseSpecHistoryQueryKey");
    expect(versionHistory).toContain("COURSE_SPEC_STALE_MS.history");
  });

  test("still caches slow-changing method vocabulary locally with explicit mutation invalidation", async () => {
    const methodsApi = await Bun.file(methodsApiPath).text();
    expect(methodsApi).toContain("methodsListCache");
    expect(methodsApi).toContain("methodsListValueCache");
    expect(methodsApi).toContain("if (methodsListCache) return methodsListCache");
    expect(methodsApi).toContain("getCached(): MethodsResponse | undefined");
    expect(methodsApi).toContain("invalidateMethodsList");
  });

  test("hydrates the editor from the cached authoring bundle instead of mount-time aggregate loading", async () => {
    const source = await Bun.file(specClientPath).text();
    expect(source).toContain("initialData: CourseSpecAuthoringData");
    expect(source).toContain("const initialSpec = initialData.spec");
    expect(source).not.toContain("const load = useCallback");
    expect(source).not.toContain("setLoading(true)");
  });

  test("Overview consumes already-loaded Teaching & Learning state without starting a tab-entry request", async () => {
    const source = await Bun.file(overviewPath).text();

    expect(source).toContain("teachingLearningApi.getCached(courseId)");
    expect(source).not.toContain("teachingLearningApi.get(courseId)");
  });

  test("Teaching & Learning consumes already-loaded profile and vocabulary without mount-time GETs", async () => {
    const source = await Bun.file(teachingLearningWorkspacePath).text();

    expect(source).toContain("teachingLearningApi.getCached(courseId)");
    expect(source).toContain("methodsApi.getCached()");
    expect(source).toContain("EMPTY_TEACHING_LEARNING_PROFILE");
    expect(source).not.toContain("teachingLearningApi.get(courseId)");
    expect(source).not.toContain("methodsApi.list()");
    expect(source).not.toContain("useEffect(");
  });

  test("preserves historical visible-order numbering and actual review session identities", () => {
    const first = {
      ...emptyWeek([]), id: "session-1", week: "1",
      topic: "Topic 1: Foundations", lectureHours: "2",
    };
    const exam = {
      ...emptyWeek([]), id: "session-8", week: "8",
      topic: "Midterm written examination", sessionType: "assessment" as const,
      otherHours: "1", assessment: "Written task",
    };
    const later = {
      ...emptyWeek([]), id: "session-9", week: "9",
      topic: "Topic 9: Forecasting", lectureHours: "2",
    };
    const weeklyPlan = [first, exam, later];
    const original = JSON.stringify(weeklyPlan);
    const courseInfo: CourseInfoForm = {
      programmeTitle: "Synthetic programme", courseTitle: "Synthetic course",
      courseCode: "SYNTHETIC", credits: "3", prerequisites: "",
      courseType: "Core", description: "Synthetic only", totalSltHours: 5,
      instructorName: "", instructorTitle: "", qualification: "", email: "",
      telephone: "", otherLecturers: "", semester: "First", programmeYear: "3",
    };
    const input = {
      courseId: "synthetic", courseInfo, weeklyPlan, clos: [],
      assessments: [], mapping: [], courseTotalSlt: 5,
    };
    const historical = buildCourseDocument({ ...input, sltPresentation: "historical" });
    expect(historical.weeklyPlan.map(w => w.week)).toEqual(["1", "2"]);
    expect(historical.weeklyPlan.map(w => w.id)).toEqual(["session-1", "session-9"]);
    expect(historical.weeklyPlan[1]?.topic).toContain("Forecasting");
    expect(historical.sltReview).toBeUndefined();

    const review = buildCourseDocument({ ...input, sltPresentation: "review" });
    expect(review.weeklyPlan.map(w => w.week)).toEqual(["1", "8", "9"]);
    expect(review.weeklyPlan.map(w => w.id)).toEqual(["session-1", "session-8", "session-9"]);
    expect(review.weeklyPlan[1]?.topic).toContain("Assessment-only session");
    expect(review.sltReview?.assessmentOnlyTotal).toBe(1);
    expect(JSON.stringify(weeklyPlan)).toBe(original);
  });
});
