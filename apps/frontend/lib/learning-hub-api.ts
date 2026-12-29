import type {
  LearningHubStudentWeek, LearningHubReadinessReceipt, LearningHubPracticeReceipt,
  LearningHubVersion, LearningHubStaffIndex, LearningHubStaffRoster, LearningHubStaffSubmission,
  LearningHubLibraryVersion, LearningHubLibraryDetail, PublishLearningHubBatchInput, PublishLearningHubLessonInput, SubmitLearningHubReadinessInput, SubmitLearningHubPracticeInput,
  SubmitLearningHubFeedbackInput,
} from "@dse-pms/shared-types";
import { api } from "./api";

const student = (offeringId: string) => "/api/student-portal/courses/" + encodeURIComponent(offeringId) + "/learning-hub";
const staff = (offeringId: string) => "/api/student-portal/manage/offerings/" + encodeURIComponent(offeringId) + "/learning-hub";
export const learningHubApi = {
  week: (offeringId: string, weekId: string) => api.get<LearningHubStudentWeek>(student(offeringId) + "/weeks/" + encodeURIComponent(weekId)),
  readiness: (offeringId: string, lessonId: string, input: SubmitLearningHubReadinessInput) => api.post<LearningHubReadinessReceipt>(student(offeringId) + "/lessons/" + encodeURIComponent(lessonId) + "/readiness", input),
  submit: (offeringId: string, lessonId: string, input: SubmitLearningHubPracticeInput) => api.post<LearningHubPracticeReceipt>(student(offeringId) + "/lessons/" + encodeURIComponent(lessonId) + "/submission", input),
  index: (offeringId: string) => api.get<LearningHubStaffIndex>(staff(offeringId)),
  libraryDetail: (offeringId: string, versionId: string) => api.get<LearningHubLibraryDetail>(staff(offeringId) + "/library/" + encodeURIComponent(versionId)),
  createLibrary: (offeringId: string, input: PublishLearningHubLessonInput) => api.post<LearningHubLibraryVersion>(staff(offeringId) + "/library", input),
  publishBatch: (offeringId: string, input: PublishLearningHubBatchInput) => api.post<LearningHubVersion[]>(staff(offeringId) + "/publications", input),
  roster: (offeringId: string, lessonId: string) => api.get<LearningHubStaffRoster>(staff(offeringId) + "/lessons/" + encodeURIComponent(lessonId)),
  submission: (offeringId: string, submissionId: string) => api.get<LearningHubStaffSubmission>(staff(offeringId) + "/submissions/" + encodeURIComponent(submissionId)),
  feedback: (offeringId: string, submissionId: string, input: SubmitLearningHubFeedbackInput) => api.post<LearningHubPracticeReceipt>(staff(offeringId) + "/submissions/" + encodeURIComponent(submissionId) + "/feedback", input),
};
