"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Eye,
  FileCheck2,
  Send,
  UserRound,
} from "lucide-react";
import {
  isConstructiveAlignmentReady,
  type CourseSpecReviewStatus,
  type DateSection as DateSectionValue,
  type SpecSectionStatus,
} from "@dse-pms/shared-types";
import { Button } from "@dse-pms/ui";
import type { CourseView } from "@/lib/courses";
import { courseSpecApi } from "@/lib/course-spec";
import {
  buildReviewReadinessItems,
  reviewAuthoringItems,
  reviewValidationItems,
  type ReviewReadinessItem,
  type ReviewReadinessItemId,
} from "./review-submit-readiness";

const STATUS_META: Record<
  CourseSpecReviewStatus,
  { label: string; description: string }
> = {
  draft: { label: "Draft", description: "Work in progress" },
  submitted: {
    label: "Submitted",
    description: "Waiting for Head of Program review",
  },
  underReview: {
    label: "Under Review",
    description: "In review by Head of Program",
  },
  changesRequested: { label: "Changes Requested", description: "Action required" },
  resubmitted: { label: "Resubmitted", description: "Pending review" },
  approved: { label: "Approved", description: "Final approval" },
};

const FLOW: CourseSpecReviewStatus[] = [
  "draft",
  "submitted",
  "underReview",
  "changesRequested",
  "resubmitted",
  "approved",
];

const EDITABLE_REVIEW_STATUSES: CourseSpecReviewStatus[] = [
  "draft",
  "changesRequested",
];

const isEditableReviewStatus = (status: CourseSpecReviewStatus) =>
  EDITABLE_REVIEW_STATUSES.includes(status);

const CONSTRUCTIVE_ALIGNMENT_BLOCKING_COPY =
  "Constructive Alignment is incomplete. Every active CLO must be linked to at least one Weekly Plan item and at least one active Assessment before submission.";

const CONSTRUCTIVE_ALIGNMENT_PASSED_COPY =
  "PMS verified that every active CLO is taught in the Weekly Plan and assessed by an active assessment.";

type ReadinessSectionId = Exclude<ReviewReadinessItemId, "date">;

export function ReviewSubmitSection({
  course,
  status,
  review,
  cloReady,
  teachingLearningReady,
  sourceAlignmentReady,
  specificationDate,
  onSubmit,
  onPreview,
  onGoToSection,
  saving,
  canReview,
  onRequestChanges,
  onApprove,
}: {
  course: CourseView;
  status: Record<string, SpecSectionStatus>;
  review: {
    status: CourseSpecReviewStatus;
    submissionVersion: number;
    submittedAt: string | null;
    submittedById: string | null;
    submissionNote: string;
    actions: {
      id: string;
      submissionVersion: number;
      action: "submitted" | "resubmitted" | "changesRequested" | "approved";
      actorId: string;
      note: string;
      createdAt: string;
    }[];
  };
  cloReady: boolean;
  teachingLearningReady: boolean;
  /** Draft editor uses the same canonical instructional alignment as submission. */
  sourceAlignmentReady?: boolean;
  specificationDate: DateSectionValue;
  /** Kept in the component contract for read-only/spec-client compatibility; date is now system-assigned. */
  onSaveSpecificationDate: (value: DateSectionValue) => Promise<boolean>;
  onSubmit: (note: string) => Promise<boolean>;
  onPreview: () => void;
  onGoToSection: (id: ReadinessSectionId) => void;
  saving: boolean;
  canReview: boolean;
  onRequestChanges: (note: string) => Promise<boolean>;
  onApprove: (note: string) => Promise<boolean>;
}) {
  const [note, setNote] = useState(review.submissionNote);
  const [reviewNote, setReviewNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [constructiveAlignmentReady, setConstructiveAlignmentReady] =
    useState(false);
  const [alignmentLoading, setAlignmentLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    if (sourceAlignmentReady !== undefined) {
      setConstructiveAlignmentReady(sourceAlignmentReady);
      setAlignmentLoading(false);
      return;
    }
    setAlignmentLoading(true);

    void courseSpecApi
      .get(course.id)
      .then((spec) => {
        if (cancelled) return;

        const clos =
          (
            spec.data.clos as
              | {
                  items?: Array<{
                    code?: unknown;
                    status?: unknown;
                  }>;
                }
              | undefined
          )?.items ?? [];
        const weeks =
          (
            spec.data.slt as
              | { weeks?: Array<{ cloCodes?: unknown }> }
              | undefined
          )?.weeks ?? [];
        const assessments =
          (
            spec.data.assessmentPlan as
              | {
                  items?: Array<{
                    status?: unknown;
                    cloCodes?: unknown;
                  }>;
                }
              | undefined
          )?.items ?? [];

        setConstructiveAlignmentReady(
          isConstructiveAlignmentReady(
            clos.map((clo) => ({
              code: typeof clo.code === "string" ? clo.code : "",
              status: clo.status === "inactive" ? "inactive" : "active",
            })),
            weeks.map((week) => ({
              cloCodes: Array.isArray(week.cloCodes)
                ? week.cloCodes.map(String)
                : [],
            })),
            assessments.map((assessment) => ({
              status:
                assessment.status === "inactive" ? "inactive" : "active",
              cloCodes: Array.isArray(assessment.cloCodes)
                ? assessment.cloCodes.map(String)
                : [],
            })),
          ),
        );
      })
      .catch(() => {
        if (!cancelled) setConstructiveAlignmentReady(false);
      })
      .finally(() => {
        if (!cancelled) setAlignmentLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [course.id, status, sourceAlignmentReady]);

  const readinessItems = useMemo<ReviewReadinessItem[]>(
    () =>
      buildReviewReadinessItems({
        status,
        cloReady,
        teachingLearningReady,
        constructiveAlignmentReady:
          !alignmentLoading && constructiveAlignmentReady,
      }),
    [
      status,
      cloReady,
      teachingLearningReady,
      alignmentLoading,
      constructiveAlignmentReady,
    ],
  );
  const authoringItems = reviewAuthoringItems(readinessItems);
  const validationItems = reviewValidationItems(readinessItems);
  const completedAuthoring = authoringItems.filter((item) => item.complete);
  const authoringReady = completedAuthoring.length === authoringItems.length;
  const incomplete = readinessItems.filter((item) => !item.complete);
  const otherIncomplete = incomplete.filter((item) => item.id !== "mapping");
  const alignmentItem = validationItems[0];
  const alignmentIncomplete =
    !alignmentLoading && !constructiveAlignmentReady;
  const hasPersistedSpecificationDate = Boolean(specificationDate.date?.trim());
  const legacyMissingResubmissionDate =
    review.status === "changesRequested" && !hasPersistedSpecificationDate;
  const ready = incomplete.length === 0 && !legacyMissingResubmissionDate;
  const canSubmit =
    ready &&
    (review.status === "draft" || review.status === "changesRequested") &&
    !saving &&
    !submitting;
  const currentIndex = FLOW.indexOf(review.status);
  const editingEnabled = isEditableReviewStatus(review.status);
  const waitingForReview =
    review.status === "submitted" ||
    review.status === "underReview" ||
    review.status === "resubmitted";

  const goToReadinessItem = (item: ReviewReadinessItem) => {
    if (item.id === "date") return;
    onGoToSection(item.id);
  };

  const submit = async () => {
    if (alignmentIncomplete) {
      onGoToSection("mapping");
      return;
    }
    if (!ready) return;

    setSubmitting(true);
    try {
      await onSubmit(note);
    } finally {
      setSubmitting(false);
    }
  };

  const statusMessage = (() => {
    switch (review.status) {
      case "draft":
        return ready
          ? "Your course specification is ready. Review the document, then submit it to the Head of Program."
          : "Complete the required authoring areas and validation checks before submitting.";
      case "submitted":
        return "Your course specification has been submitted and is waiting for the Head of Program review.";
      case "underReview":
        return "Your course specification is currently under review. Editing is locked until the review is completed.";
      case "changesRequested":
        return legacyMissingResubmissionDate
          ? "This legacy course specification is missing its original Specification Date, so resubmission is blocked until the record is repaired."
          : "Changes have been requested. Continue editing the course specification, then resubmit it for review.";
      case "resubmitted":
        return "Your revised course specification has been resubmitted and is waiting for review.";
      case "approved":
        return "Your course specification has been approved. Editing is locked for the approved version.";
    }
  })();

  return (
    <div className="space-y-4 pb-20">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-foreground">Review & Submit</h2>
          <p className="text-sm text-muted-foreground">
            Prepare and submit your course specification for review by the Head of Program.
          </p>
        </div>
        <div className="grid w-full gap-2 sm:flex sm:w-auto">
          {canReview && review.status === "approved" ? (
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={`/courses/${course.id}/spec/revision`} />}
              className="h-11 w-full sm:h-9 sm:w-auto"
            >
              Create Revision
            </Button>
          ) : null}
          <Button
            variant="outline"
            onClick={onPreview}
            className="h-11 w-full sm:h-9 sm:w-auto"
          >
            <Eye className="mr-2 h-4 w-4" />
            Preview Document
          </Button>
        </div>
      </div>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">Submission Status</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {STATUS_META[review.status].label}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
            Step {currentIndex + 1} of {FLOW.length}
          </span>
        </div>

        <div className="mt-5 md:hidden">
          <div
            className="flex w-full items-center"
            aria-label={`Review workflow: step ${currentIndex + 1} of ${FLOW.length}, ${STATUS_META[review.status].label}`}
          >
            {FLOW.map((item, index) => {
              const active = item === review.status;
              const passed = index < currentIndex;

              return (
                <div
                  key={item}
                  className="flex min-w-0 flex-1 items-center last:flex-none"
                >
                  <span
                    aria-current={active ? "step" : undefined}
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-semibold ${
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-sm"
                        : passed
                          ? "border-success-foreground bg-success-bg text-success-foreground"
                          : "border-border bg-card text-muted-foreground"
                    }`}
                  >
                    {passed ? "✓" : index + 1}
                  </span>
                  {index < FLOW.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className={`mx-1 h-px min-w-0 flex-1 ${
                        passed ? "bg-success" : "bg-border"
                      }`}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
          <div className="mt-3 rounded-lg bg-muted/30 px-3 py-2.5">
            <p className="text-xs font-semibold text-foreground">
              {STATUS_META[review.status].label}
            </p>
            <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">
              {STATUS_META[review.status].description}
            </p>
          </div>
        </div>

        <div className="mt-5 hidden overflow-x-auto pb-1 md:block">
          <div className="flex min-w-[780px]">
            {FLOW.map((item, index) => {
              const active = item === review.status;
              const passed = index < currentIndex;
              const nextPassed = index + 1 < currentIndex;

              return (
                <div key={item} className="relative min-w-0 flex-1 px-2 first:pl-0 last:pr-0">
                  {index < FLOW.length - 1 ? (
                    <div
                      className={`absolute left-[calc(50%+18px)] right-[-50%] top-[18px] h-px ${
                        nextPassed || passed ? "bg-success" : "bg-border"
                      }`}
                    />
                  ) : null}

                  <div className="relative flex flex-col items-center text-center">
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-xs font-semibold ${
                        active
                          ? "border-primary bg-primary text-primary-foreground shadow-sm"
                          : passed
                            ? "border-success-foreground bg-success-bg text-success-foreground"
                            : "border-border bg-card text-muted-foreground"
                      }`}
                    >
                      {passed ? "✓" : index + 1}
                    </span>
                    <p
                      className={`mt-2 whitespace-nowrap text-[11px] font-semibold ${
                        active ? "text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      {STATUS_META[item].label}
                    </p>
                    <p className="mt-0.5 max-w-[130px] text-[9px] leading-3 text-muted-foreground">
                      {STATUS_META[item].description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div
          className={`mt-4 rounded-lg border px-3 py-2.5 text-xs ${
            ready && review.status === "draft"
              ? "border-border bg-success-bg text-success-foreground"
              : "border-border bg-info-bg text-info-foreground"
          }`}
        >
          {statusMessage}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">Course Information</p>
              <h3 className="mt-4 text-2xl font-bold text-foreground">{course.code}</h3>
              <p className="break-words text-base font-medium text-foreground">{course.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">{course.credits ?? "—"} Credits</p>
            </div>
            <FileCheck2 className="h-5 w-5 shrink-0 text-primary" />
          </div>
          <div className="mt-5 space-y-2 border-t border-border pt-4 text-xs">
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Lecturer</span>
              <span className="min-w-0 break-words text-right font-medium text-foreground">{course.lecturer?.name ?? "—"}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Version</span>
              <span className="font-medium text-foreground">v{review.submissionVersion || 1}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Last submitted</span>
              <span className="min-w-0 break-words text-right font-medium text-foreground">
                {review.submittedAt ? new Date(review.submittedAt).toLocaleString() : "Not submitted"}
              </span>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-foreground">Course Specification Readiness</p>
              <p className="mt-1 text-xs text-muted-foreground">Authoring areas and validation</p>
            </div>
            <span
              className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${
                authoringReady ? "bg-success-bg text-success-foreground" : "bg-warning-bg text-warning-foreground"
              }`}
            >
              {completedAuthoring.length}/{authoringItems.length} authoring areas complete
            </span>
          </div>
          <div className="mt-4 space-y-2">
            {authoringItems.map((section) => {
              const done = section.complete;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => editingEnabled && !done && goToReadinessItem(section)}
                  disabled={!editingEnabled || done}
                  className={`flex w-full items-center gap-2 rounded-md px-1 py-1 text-left ${
                    editingEnabled && !done ? "hover:bg-muted/50" : "cursor-default"
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-success-foreground" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-warning-foreground" />
                  )}
                  <span className="min-w-0 flex-1 text-xs text-foreground">{section.title}</span>
                  <span className={`shrink-0 text-[11px] ${done ? "text-success-foreground" : "text-warning-foreground"}`}>
                    {done ? "Complete" : "Incomplete"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 border-t border-border pt-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Validation check
            </p>
            <button
              type="button"
              onClick={() =>
                editingEnabled && alignmentIncomplete && onGoToSection("mapping")
              }
              disabled={!editingEnabled || !alignmentIncomplete}
              className={`mt-2 w-full rounded-lg border p-3 text-left ${
                alignmentLoading
                  ? "cursor-default border-border bg-muted/20"
                  : constructiveAlignmentReady
                    ? "cursor-default border-border bg-success-bg"
                    : editingEnabled
                      ? "border-border bg-warning-bg transition-colors hover:bg-surface-hover"
                      : "cursor-default border-border bg-warning-bg"
              }`}
            >
              <span className="flex items-start gap-2">
                {alignmentLoading ? (
                  <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                ) : constructiveAlignmentReady ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-foreground" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-foreground">
                      {alignmentItem?.title ?? "Constructive Alignment"}
                    </span>
                    <span
                      className={`shrink-0 text-[11px] ${
                        alignmentLoading
                          ? "text-muted-foreground"
                          : constructiveAlignmentReady
                            ? "text-success-foreground"
                            : "text-warning-foreground"
                      }`}
                    >
                      {alignmentLoading
                        ? "Checking…"
                        : constructiveAlignmentReady
                          ? "Passed"
                          : "Needs attention"}
                    </span>
                  </span>
                  <span className="mt-1 block text-[11px] leading-4 text-foreground">
                    {alignmentLoading
                      ? "Checking current CLO, Weekly Plan, and Assessment links."
                      : constructiveAlignmentReady
                        ? CONSTRUCTIVE_ALIGNMENT_PASSED_COPY
                        : CONSTRUCTIVE_ALIGNMENT_BLOCKING_COPY}
                  </span>
                  {editingEnabled && alignmentIncomplete ? (
                    <span className="mt-2 block text-[11px] font-medium text-warning-foreground">
                      Review Constructive Alignment →
                    </span>
                  ) : null}
                </span>
              </span>
            </button>
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-foreground">Next Steps</p>
            <span className="shrink-0 text-xs font-medium text-muted-foreground">
              {review.status === "draft"
                ? incomplete.length
                  ? `${incomplete.length} required`
                  : "Ready"
                : review.status === "changesRequested"
                  ? "Action required"
                  : review.status === "approved"
                    ? "Complete"
                    : "Waiting"}
            </span>
          </div>

          {review.status === "draft" && incomplete.length ? (
            <div className="mt-4 space-y-2">
              <p className="text-xs text-muted-foreground">
                Complete the items below before you can submit this course specification.
              </p>
              {alignmentIncomplete ? (
                <button
                  type="button"
                  onClick={() => onGoToSection("mapping")}
                  className="w-full rounded-lg border border-border bg-warning-bg p-3 text-left text-xs text-warning-foreground transition-colors hover:bg-surface-hover"
                >
                  <span className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">Constructive Alignment needs attention.</span>
                      <span className="mt-1 block">
                        Every active CLO must be linked to at least one Weekly Plan item and at least one active Assessment before submission.
                      </span>
                      <span className="mt-2 block font-medium">Review Constructive Alignment →</span>
                    </span>
                  </span>
                </button>
              ) : null}
              {otherIncomplete.slice(0, 3).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => goToReadinessItem(item)}
                  className="flex w-full items-center gap-2 rounded-lg border border-border bg-warning-bg p-3 text-left text-xs text-warning-foreground transition-colors hover:bg-surface-hover"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1">Complete {item.title}</span>
                  <span aria-hidden="true" className="shrink-0">→</span>
                </button>
              ))}
              {otherIncomplete.length > 3 ? (
                <p className="text-xs text-muted-foreground">+ {otherIncomplete.length - 3} more required authoring area(s)</p>
              ) : null}
            </div>
          ) : review.status === "draft" ? (
            <div className="mt-4 rounded-lg border border-border bg-success-bg p-4 text-xs text-success-foreground">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold">All authoring areas are complete and Constructive Alignment passed.</p>
                  <p className="mt-1 text-success-foreground">Specification Date will be assigned automatically when you submit.</p>
                </div>
              </div>
            </div>
          ) : review.status === "changesRequested" ? (
            <div className="mt-4 rounded-lg border border-border bg-warning-bg p-4 text-xs text-warning-foreground">
              <p className="font-semibold">Changes requested.</p>
              <p className="mt-1">Review the comments and update the course specification before resubmitting.</p>
              {legacyMissingResubmissionDate ? (
                <div className="mt-3 rounded-lg border border-warning-foreground/40 bg-background/70 p-3">
                  <p className="font-semibold">Original Specification Date is missing.</p>
                  <p className="mt-1">
                    PMS will not invent a new date during resubmission. This legacy record needs an authorized repair before it can be resubmitted.
                  </p>
                </div>
              ) : null}
              {alignmentIncomplete ? (
                <button
                  type="button"
                  onClick={() => onGoToSection("mapping")}
                  className="mt-3 w-full rounded-lg border border-warning-foreground/40 bg-background/70 p-3 text-left"
                >
                  <span className="block font-semibold">Constructive Alignment needs attention.</span>
                  <span className="mt-1 block">
                    Every active CLO must be linked to at least one Weekly Plan item and at least one active Assessment before submission.
                  </span>
                  <span className="mt-2 block font-medium">Review Constructive Alignment →</span>
                </button>
              ) : null}
            </div>
          ) : review.status === "approved" ? (
            <div className="mt-4 rounded-lg border border-border bg-success-bg p-4 text-xs text-success-foreground">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold">Course specification approved.</p>
                  <p className="mt-1 text-success-foreground">The approved version is locked for editing.</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-lg border border-border bg-info-bg p-4 text-xs text-info-foreground">
              <p className="font-semibold">No action required from you right now.</p>
              <p className="mt-1">The course specification is locked while it is in the review workflow.</p>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-xl border border-border bg-card p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-foreground">Specification Date</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {hasPersistedSpecificationDate
                ? "Assigned automatically when this academic version was first submitted. Resubmission and Head approval do not change it."
                : review.status === "draft"
                  ? "PMS will assign this automatically from the programme server date when you first submit for review."
                  : "No Specification Date is recorded for this version."}
            </p>
          </div>
          <span
            className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${
              hasPersistedSpecificationDate
                ? "bg-success-bg text-success-foreground"
                : review.status === "draft"
                  ? "bg-info-bg text-info-foreground"
                  : "bg-warning-bg text-warning-foreground"
            }`}
          >
            {hasPersistedSpecificationDate
              ? "Assigned"
              : review.status === "draft"
                ? "Automatic on submission"
                : "Missing"}
          </span>
        </div>
        <div className="mt-4 max-w-xl rounded-lg border border-border bg-muted/20 px-4 py-3">
          <p className="text-xs font-medium text-muted-foreground">Official document date</p>
          <p className="mt-1 break-words text-sm font-semibold text-foreground">
            {specificationDate.date || "Will be set on first submission"}
          </p>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-primary" />
            <p className="text-sm font-semibold text-foreground">Document Preview</p>
          </div>
          <div className="mt-4 flex h-52 items-center justify-center rounded-lg border border-border bg-muted/20">
            <div className="w-40 rounded-md border border-border bg-background p-4 shadow-sm">
              <div className="h-2 w-20 rounded bg-foreground/20" />
              <div className="mt-3 space-y-2">
                <div className="h-1.5 w-full rounded bg-muted" />
                <div className="h-1.5 w-5/6 rounded bg-muted" />
                <div className="h-1.5 w-full rounded bg-muted" />
                <div className="h-8 w-full rounded bg-muted/70" />
              </div>
            </div>
          </div>
          <Button variant="outline" className="mt-3 h-11 w-full sm:h-9" onClick={onPreview}>
            <Eye className="mr-2 h-4 w-4" />
            View Full Document
          </Button>
        </section>

        <section className="rounded-xl border border-border bg-card p-5 lg:col-span-2">
          <div className="flex items-center gap-2">
            <Send className="h-4 w-4 text-primary" />
            <p className="text-sm font-semibold text-foreground">Submission</p>
          </div>

          <div className="mt-4 rounded-lg bg-muted/30 p-4">
            <div className="flex items-start gap-3">
              <div className="shrink-0 rounded-full bg-primary/10 p-2">
                {review.status === "approved" ? (
                  <CheckCircle2 className="h-4 w-4 text-success-foreground" />
                ) : waitingForReview ? (
                  <Clock3 className="h-4 w-4 text-primary" />
                ) : (
                  <UserRound className="h-4 w-4 text-primary" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  {review.status === "draft"
                    ? ready
                      ? "Ready to submit your course specification?"
                      : "Complete your course specification first"
                    : review.status === "changesRequested"
                      ? "Changes requested — continue editing"
                      : STATUS_META[review.status].label}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {review.status === "draft"
                    ? ready
                      ? "The current saved version will be sent to the Head of Program. PMS will stamp the Specification Date at submission."
                      : "Submission is disabled until all authoring areas are complete and validation checks pass."
                    : review.status === "changesRequested"
                      ? "Review the requested changes, update the course specification, and resubmit when ready."
                      : statusMessage}
                </p>
              </div>
            </div>

            {editingEnabled ? (
              <label className="mt-4 block">
                <span className="text-xs font-medium text-foreground">
                  Submission note <span className="font-normal text-muted-foreground">(optional)</span>
                </span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add a short note for the reviewer…"
                  className="mt-1.5 min-h-20 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  disabled={!canSubmit}
                />
              </label>
            ) : null}
          </div>

          {review.submittedAt ? (
            <div className="mt-4 grid gap-2 rounded-lg border border-border bg-background px-3 py-2.5 text-xs sm:grid-cols-3">
              <div>
                <p className="text-muted-foreground">Submitted</p>
                <p className="mt-0.5 break-words font-medium text-foreground">
                  {new Date(review.submittedAt).toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Version</p>
                <p className="mt-0.5 font-medium text-foreground">v{review.submissionVersion || 1}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Status</p>
                <p className="mt-0.5 break-words font-medium text-foreground">{STATUS_META[review.status].label}</p>
              </div>
            </div>
          ) : null}

          <div className="mt-4 rounded-lg border border-border bg-background px-3 py-2.5">
            <div className="flex items-start gap-2">
              {review.status === "draft" && !ready ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground" />
              ) : review.status === "approved" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-foreground" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success-foreground" />
              )}
              <p className="min-w-0 text-xs font-medium text-foreground">
                {review.status === "draft"
                  ? ready
                    ? "Ready to submit. Specification Date will be assigned automatically."
                    : `${incomplete.length} readiness check${incomplete.length === 1 ? " needs" : "s need"} attention.`
                  : review.status === "changesRequested"
                    ? legacyMissingResubmissionDate
                      ? "Resubmission is blocked because the original Specification Date is missing."
                      : "You can edit the course specification and resubmit after making the requested changes."
                    : review.status === "approved"
                      ? "This approved version is locked for editing."
                      : "Editing and submission are locked while the course specification is in the review workflow."}
              </p>
            </div>
          </div>
        </section>
      </div>

      {canReview && ["submitted", "resubmitted", "underReview"].includes(review.status) ? (
        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 shrink-0 text-primary" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">Head of Program Review</p>
              <p className="text-xs text-muted-foreground">Review the submitted course specification before approving it for use.</p>
            </div>
          </div>

          <label className="mt-4 block">
            <span className="text-xs font-medium text-foreground">Review note</span>
            <textarea
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              placeholder="Add a comment for the lecturer. Required when requesting changes."
              className="mt-1.5 min-h-24 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              disabled={reviewing}
            />
          </label>

          <div className="mt-3 grid gap-2 sm:flex sm:flex-wrap sm:justify-end">
            <Button
              variant="outline"
              className="h-11 w-full sm:h-9 sm:w-auto"
              onClick={async () => {
                setReviewing(true);
                const ok = await onRequestChanges(reviewNote);
                if (ok) setReviewNote("");
                setReviewing(false);
              }}
              disabled={reviewing || !reviewNote.trim()}
            >
              {reviewing ? "Saving…" : "Request Changes"}
            </Button>
            <Button
              className="h-11 w-full sm:h-9 sm:w-auto"
              onClick={async () => {
                setReviewing(true);
                const ok = await onApprove(reviewNote);
                if (ok) setReviewNote("");
                setReviewing(false);
              }}
              disabled={reviewing}
            >
              {reviewing ? "Approving…" : "Approve"}
            </Button>
          </div>
        </section>
      ) : null}

      <section className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-center gap-2">
          <Clock3 className="h-4 w-4 text-primary" />
          <p className="text-sm font-semibold text-foreground">Review History</p>
        </div>
        {review.actions.length ? (
          <div className="mt-4 space-y-3">
            {review.actions.map((action) => (
              <div key={action.id} className="rounded-lg border border-border bg-background p-3">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <p className="text-xs font-semibold text-foreground">
                    {action.action === "submitted"
                      ? "Submitted for review"
                      : action.action === "resubmitted"
                        ? "Resubmitted for review"
                        : action.action === "changesRequested"
                          ? "Changes requested"
                          : "Approved"}
                  </p>
                  <span className="break-words text-[11px] text-muted-foreground">
                    v{action.submissionVersion} · {new Date(action.createdAt).toLocaleString()}
                  </span>
                </div>
                {action.note ? <p className="mt-1 break-words text-sm text-muted-foreground">{action.note}</p> : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-lg border border-dashed border-border p-6 text-center">
            <p className="text-sm font-medium text-foreground">No review history yet.</p>
            <p className="mt-1 text-xs text-muted-foreground">Submission and reviewer decisions will appear here.</p>
          </div>
        )}
      </section>

      <div
        className={`sticky bottom-3 z-10 rounded-xl border p-3 shadow-lg backdrop-blur ${
          review.status === "approved"
            ? "border-success-foreground/40 bg-card/95"
            : ready && editingEnabled
              ? "border-success-foreground/40 bg-card/95"
              : "border-border bg-card/95"
        }`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {review.status === "approved" || (ready && editingEnabled) ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success-foreground" />
              ) : (
                <Clock3 className="h-4 w-4 shrink-0 text-primary" />
              )}
              <p className="min-w-0 text-sm font-semibold text-foreground">
                {review.status === "draft"
                  ? ready
                    ? "Ready to submit"
                    : `${incomplete.length} readiness check${incomplete.length === 1 ? " needs" : "s need"} attention`
                  : review.status === "changesRequested"
                    ? ready
                      ? "Ready to update and resubmit"
                      : legacyMissingResubmissionDate
                        ? "Original Specification Date needs repair"
                        : `${incomplete.length} readiness check${incomplete.length === 1 ? " needs" : "s need"} attention`
                    : review.status === "approved"
                      ? "Course specification approved"
                      : STATUS_META[review.status].label}
              </p>
            </div>
            <p className="mt-0.5 break-words text-[11px] text-muted-foreground">
              {review.status === "draft"
                ? ready
                  ? `All ${authoringItems.length} authoring areas are complete and Constructive Alignment passed. Specification Date will be stamped when submitted.`
                  : "Complete the required authoring areas and validation checks before submitting for review."
                : review.status === "changesRequested"
                  ? ready
                    ? `All ${authoringItems.length} authoring areas are complete and Constructive Alignment passed. Resubmit the updated version when ready.`
                    : legacyMissingResubmissionDate
                      ? "PMS will not replace a missing original date with the resubmission date."
                      : "Complete the required authoring areas and validation checks before resubmitting."
                  : review.status === "approved"
                    ? "This approved version is read-only."
                    : "The course specification is locked while it is in the review workflow."}
            </p>
          </div>

          <div className="grid w-full gap-2 sm:flex sm:w-auto sm:shrink-0 sm:items-center">
            {editingEnabled ? (
              <span
                className={`w-fit rounded-full px-2.5 py-1 text-xs font-medium ${
                  authoringReady ? "bg-success-bg text-success-foreground" : "bg-warning-bg text-warning-foreground"
                }`}
              >
                {completedAuthoring.length}/{authoringItems.length} authoring
              </span>
            ) : null}
            <Button
              variant="outline"
              onClick={onPreview}
              className="h-11 w-full sm:h-9 sm:w-auto"
            >
              <Eye className="mr-2 h-4 w-4" />
              Preview
            </Button>
            {review.status === "draft" ? (
              <Button
                onClick={submit}
                disabled={!canSubmit}
                className="h-11 w-full sm:h-9 sm:w-auto"
              >
                <Send className="mr-2 h-4 w-4" />
                {submitting ? "Submitting…" : "Submit for Review"}
              </Button>
            ) : review.status === "changesRequested" && incomplete.length > 0 ? (
              <Button
                variant="default"
                onClick={() => goToReadinessItem(incomplete[0]!)}
                className="h-11 w-full sm:h-9 sm:w-auto"
              >
                Continue Editing
              </Button>
            ) : review.status === "changesRequested" ? (
              <Button
                onClick={submit}
                disabled={!canSubmit}
                className="h-11 w-full sm:h-9 sm:w-auto"
              >
                <Send className="mr-2 h-4 w-4" />
                {submitting ? "Resubmitting…" : "Resubmit for Review"}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
