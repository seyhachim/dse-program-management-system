import { describe, expect, test } from "bun:test";
import { LearningHubLessonContentSchema, PublishLearningHubLessonSchema, SubmitLearningHubPracticeSchema, SubmitLearningHubReadinessSchema } from "@dse-pms/shared-types";
import { pilotEnabled, scoreReadiness, studentContent } from "./learning-hub-service.ts";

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
