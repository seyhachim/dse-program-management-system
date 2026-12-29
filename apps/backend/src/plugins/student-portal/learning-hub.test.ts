import { describe, expect, test } from "bun:test";
import { LearningHubScheduleSchema, PublishLearningHubBatchSchema, LearningHubLessonContentSchema, PublishLearningHubLessonSchema, SubmitLearningHubPracticeSchema, SubmitLearningHubReadinessSchema } from "@dse-pms/shared-types";
import { pilotEnabled, scoreReadiness, studentContent, isSubmissionOpen, windowsOverlap } from "./learning-hub-service.ts";

const content = LearningHubLessonContentSchema.parse({
  title: "Synthetic lesson", preparation: "Prepare", inClass: "Practice", task: "Reflect",
  starter: { html: "<h1>Example</h1>", css: "", js: "" },
  questions: Array.from({ length: 5 }, (_, i) => ({
    prompt: "Question " + i, options: ["A", "B", "C", "D"], correct: i % 4,
    concept: "Concept " + i, explanation: "Synthetic explanation",
  })),
});
describe("Learning Hub formative boundary", () => {
  test("only configured offering is enabled", () => {
    expect(pilotEnabled("a", "")).toBe(false);
    expect(pilotEnabled("a", "b")).toBe(false);
    expect(pilotEnabled("a", "a")).toBe(true);
  });
  test("student lesson never contains answer keys or explanations", () => {
    const projected = studentContent(content);
    expect(projected.questions).toHaveLength(5);
    for (const q of projected.questions) {
      expect(Object.keys(q).sort()).toEqual(["concept", "options", "prompt"]);
    }
  });
  test("structured lesson content is optional, bounded and visible without answer keys", () => {
    const reading = [{ title: "DOM", text: "Select an element." }];
    const examples = [{ title: "Change text", explanation: "Run the example.", starter: { html: "<p>Test</p>", css: "", js: "" } }];
    const checks = ["The text changes."];
    const structured = LearningHubLessonContentSchema.parse({ ...content, reading, examples, checks });
    expect(studentContent(structured).reading).toEqual(reading);
    expect(studentContent(structured).examples).toEqual(examples);
    expect(studentContent(structured).checks).toEqual(checks);
    expect(studentContent(structured).questions[0]).not.toHaveProperty("correct");
    expect(studentContent(content).examples).toBeUndefined();
    expect(LearningHubLessonContentSchema.safeParse({ ...content, examples: Array(9).fill(examples[0]) }).success).toBe(false);
    expect(LearningHubLessonContentSchema.safeParse({ ...content, checks: [""] }).success).toBe(false);
    expect(LearningHubLessonContentSchema.safeParse({ ...content, reading: [{ title: "DOM", text: "hello", extra: true }] }).success).toBe(false);
  });
  test("server scores correct and zero separately and rejects incomplete/invalid inputs", () => {
    expect(scoreReadiness(content, [0,1,2,3,0])).toBe(5);
    expect(scoreReadiness(content, [1,2,3,0,1])).toBe(0);
    expect(() => scoreReadiness(content, [0,1])).toThrow();
    expect(() => scoreReadiness(content, [0,1,2,3,4])).toThrow();
  });
  test("strict inputs reject client-forged identity or grade and empty practice", () => {
    expect(SubmitLearningHubReadinessSchema.safeParse({answers:[0,1,2,3,0], score:5}).success).toBe(false);
    expect(SubmitLearningHubReadinessSchema.safeParse({answers:[0,1,2,3,0], enrollmentId:"fake"}).success).toBe(false);
    expect(SubmitLearningHubPracticeSchema.safeParse({html:" ",css:"",js:"",reflection:"Reflection"}).success).toBe(false);
    expect(PublishLearningHubLessonSchema.safeParse({weekId:"week-a",expectedVersion:0,reviewed:false,content}).success).toBe(false);
    expect(PublishLearningHubLessonSchema.safeParse({weekId:"week-a",expectedVersion:0,reviewed:true,content}).success).toBe(true);
  });
});

describe("Shared multi-class library publications", () => {
  const schedule = { opensAt: "2027-01-01T00:00:00.000Z", readinessDueAt: "2027-01-02T00:00:00.000Z", practiceDueAt: "2027-01-03T00:00:00.000Z" };
  const target = { offeringId:"class-a", weekId:"week-1", expectedVersion:0, schedule };
  const batch = { libraryVersionId:"library-1", reviewed:true, targets:[target, {...target, offeringId:"class-b", weekId:"week-2"}] };
  test("opt-in supports multiple exact IDs and explicit all without substring match", () => {
    expect(pilotEnabled("class-a", "class-b, class-a")).toBe(true);
    expect(pilotEnabled("class", "class-b, class-a")).toBe(false);
    expect(pilotEnabled("class-a", "*")).toBe(true);
    expect(pilotEnabled("class-a", " ")).toBe(false);
  });
  test("requires independent increasing schedules, explicit review and distinct destinations", () => {
    expect(PublishLearningHubBatchSchema.safeParse(batch).success).toBe(true);
    expect(PublishLearningHubBatchSchema.safeParse({...batch, reviewed:false}).success).toBe(false);
    expect(PublishLearningHubBatchSchema.safeParse({...batch, targets:[target,target]}).success).toBe(false);
    expect(PublishLearningHubBatchSchema.safeParse({...batch,targets:[{...target, expectedVersion:-1}]}).success).toBe(false);
    expect(LearningHubScheduleSchema.safeParse({...schedule, readinessDueAt:schedule.opensAt}).success).toBe(false);
    expect(LearningHubScheduleSchema.safeParse({...schedule, opensAt:"2027-01-01T07:00"}).success).toBe(false);
    expect(PublishLearningHubBatchSchema.safeParse({...batch,targets:[{...target,content:{}}]}).success).toBe(false);
  });
  test("deadline exclusive, future opens hidden, earlier windows never overlap", () => {
    const opens = new Date(schedule.opensAt), due = new Date(schedule.readinessDueAt);
    expect(isSubmissionOpen(opens,due,new Date(opens.getTime()-1))).toBe(false);
    expect(isSubmissionOpen(opens,due,opens)).toBe(true);
    expect(isSubmissionOpen(opens,due,due)).toBe(false);
    expect(windowsOverlap(due, new Date(due.getTime()-1))).toBe(true);
    expect(windowsOverlap(due,due)).toBe(false);
    expect(isSubmissionOpen(null,null,due)).toBe(true);
  });
});
