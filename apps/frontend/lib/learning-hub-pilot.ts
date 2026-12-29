import { learningHubOfferingEnabled, type PortalCourseDetail, type LearningHubStudentContent } from "@dse-pms/shared-types";

type PilotCourse = Pick<PortalCourseDetail, "offeringId" | "code" | "lifecycle" | "specAvailable" | "weeks">;

/** A deployment opt-in, not an authorization check. The caller must use the
 * existing authenticated, enrollment-scoped Student Portal course response. */
export function canShowLearningHubPilot(course: PilotCourse, configuredOfferingId?: string): boolean {
  return Boolean(learningHubOfferingEnabled(course.offeringId, configuredOfferingId) &&
    course.code === "WEF201" && course.lifecycle === "current" &&
    course.specAvailable && course.weeks.length > 0);
}

export function learningHubIndexHref(offeringId: string): string {
  return "/portal/courses/" + encodeURIComponent(offeringId) + "?tab=learning";
}

export function learningHubWeekHref(offeringId: string, weekId: string): string {
  return "/portal/courses/" + encodeURIComponent(offeringId) + "/learning/" + encodeURIComponent(weekId);
}

/** Presentation-only scope: never grants access or bypasses the enrollment API. */
export function isLearningFocusRoute(pathname: string, configuredOfferingId?: string): boolean {
  const match = /^\/portal\/courses\/([A-Za-z0-9_-]+)\/learning\/[A-Za-z0-9_-]+\/?$/.exec(pathname);
  return Boolean(match?.[1] && learningHubOfferingEnabled(match[1], configuredOfferingId));
}

// Resolve only an approved week belonging to the already authenticated course.
export function resolveLearningHubWeek(course: PilotCourse, weekId: string, configuredOfferingId?: string) {
  if (!canShowLearningHubPilot(course, configuredOfferingId)) return null;
  const index = course.weeks.findIndex((week) => week.id === weekId);
  if (index < 0) return null;
  return { week: course.weeks[index]!, previous: course.weeks[index - 1] ?? null, next: course.weeks[index + 1] ?? null };
}

// Presentation-only adapter; never rewrite an immutable legacy publication.
export function lessonStageText(text: string): string {
  return text.replace(/^(?:BEFORE CLASS|DURING CLASS|AFTER CLASS)(?:\s*[—–-][^\n]*)?\r?\n+/i, "").trim();
}

export function lessonReadingBlocks(content: Pick<LearningHubStudentContent, "reading" | "preparation">) {
  if (content.reading?.length) return content.reading;
  return lessonStageText(content.preparation).split(/\r?\n\s*\r?\n|\r?\n(?=\d+\.\s)/)
    .map((text) => text.trim()).filter(Boolean).map((text, i) => ({ title: "Reading " + (i + 1), text }));
}

export function lessonPracticeChecks(content: Pick<LearningHubStudentContent, "checks" | "task">) {
  if (content.checks?.length) return content.checks;
  const line = content.task.split(/\r?\n/).find((line) => /^Test these cases:/i.test(line.trim()));
  return line ? line.replace(/^\s*Test these cases:\s*/i, "").split(";").map((item) => item.trim()).filter(Boolean) : [];
}

export function makePracticePreview(html: string, css: string, js: string): string {
  // The iframe must retain sandbox="allow-scripts" without allow-same-origin.
  // Generic student-authored code is not inserted into the PMS DOM.
  const safeCss = css.replace(/<\/style/gi, "<\\/style");
  const safeJs = js.replace(/<\/script/gi, "<\\/script");
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; connect-src \'none\'; object-src \'none\'; frame-src \'none\'; form-action \'none\'; base-uri \'none\'">' +
    '<style>' + safeCss + '</style></head><body>' + html +
    '<script>' + safeJs + '</script></body></html>';
}

export const pilotQuestions = [
  { prompt: "Which technology describes the structure of a webpage?", options: ["HTML", "CSS", "JavaScript"], correct: 0, explanation: "HTML describes content and structure." },
  { prompt: "Which technology controls visual presentation?", options: ["JavaScript", "CSS", "HTML"], correct: 1, explanation: "CSS controls styling and layout." },
  { prompt: "Which technology can respond to a button click?", options: ["CSS", "HTML alone", "JavaScript"], correct: 2, explanation: "JavaScript can listen for events and update the DOM." },
  { prompt: "Which element identifies the main heading?", options: ["h1", "p", "input"], correct: 0, explanation: "h1 indicates the highest-level heading." },
  { prompt: "Which property changes text without parsing it as HTML?", options: ["href", "textContent", "className"], correct: 1, explanation: "textContent sets plain text." },
] as const;

export function scorePractice(answers: readonly (number | null)[]): number | null {
  if (answers.length !== pilotQuestions.length ||
      pilotQuestions.some((question, i) => { const answer = answers[i]; return typeof answer !== "number" || !Number.isInteger(answer) || answer < 0 || answer >= question.options.length; })) return null;
  return pilotQuestions.reduce((score, question, i) => score + Number(answers[i] === question.correct), 0);
}
