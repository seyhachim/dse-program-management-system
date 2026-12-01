"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  ClipboardList,
  ChevronDown,
  ChevronRight,
  Copy,
  Info,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@dse-pms/ui";
import {
  assessmentEvidenceLabel,
  assessmentSltHours,
  assessmentTotalWeight,
  assessmentTypeChip,
  type AssessmentForm,
} from "./assessment-model";
import {
  tsa301AssessmentGroups,
  TSA301_PILOT_COURSE_ID,
  type AssessmentDisplayGroup,
  type IndexedAssessment,
} from "./assessment-plan-presentation";
import { type CloForm, withCodes } from "./clo-model";
import { cloChip } from "./weekly-plan-model";
import {
  CourseSpecAuthoringHeader,
  CourseSpecAuthoringStack,
  CourseSpecEmptyState,
  CourseSpecNotice,
} from "./authoring-section-ui";

export {
  EMPTY_ASSESSMENTS,
  toAssessmentForm,
  toAssessmentPayload,
  type AssessmentForm,
} from "./assessment-model";

export function AssessmentSection({
  value,
  clos: cloValue,
  courseId,
  ready,
  onPersist,
}: {
  value: AssessmentForm[];
  clos: CloForm[];
  courseId: string;
  ready: boolean;
  onPersist: (items: AssessmentForm[]) => Promise<boolean>;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const isTsaPilot = courseId === TSA301_PILOT_COURSE_ID;
  const groups = useMemo(() => tsa301AssessmentGroups(courseId, value), [courseId, value]);
  const indexed = value.map((assessment, index) => ({ assessment, index }));
  const inactive = indexed.filter(({ assessment }) => assessment.status === "inactive");
  type DisplayRow =
    | { kind: "group"; group: AssessmentDisplayGroup; number: number }
    | ({ kind: "item"; number: number | string } & IndexedAssessment);
  const rows: DisplayRow[] = groups
    ? [
        ...groups.flatMap<DisplayRow>((group, i) =>
          group.items.length === 1
            ? [{ kind: "item", ...group.items[0]!, number: i + 1 }]
            : [
                { kind: "group", group, number: i + 1 },
                ...(expanded.has(group.code)
                  ? group.items.map((item): DisplayRow => ({ kind: "item", ...item, number: "↳" }))
                  : []),
              ],
        ),
        ...(showInactive
          ? inactive.map((item): DisplayRow => ({ kind: "item", ...item, number: "—" }))
          : []),
      ]
    : indexed
        .filter(({ assessment }) => !isTsaPilot || showInactive || assessment.status !== "inactive")
        .map((item, i): DisplayRow => ({ kind: "item", ...item, number: i + 1 }));
  const toggleGroup = (code: string) => setExpanded((previous) => {
    const next = new Set(previous);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    return next;
  });
  const clos = useMemo(() => withCodes(cloValue), [cloValue]);
  const total = assessmentTotalWeight(value);

  const activeAssessments = useMemo(
    () => value.filter((assessment) => assessment.status !== "inactive"),
    [value],
  );

  const assessedCloCodes = useMemo(() => {
    const codes = new Set<string>();
    for (const assessment of activeAssessments) {
      for (const code of assessment.cloCodes) codes.add(code);
    }
    return codes;
  }, [activeAssessments]);

  const unassessedClos = useMemo(
    () => clos.filter((clo) => !assessedCloCodes.has(clo.code)),
    [clos, assessedCloCodes],
  );

  const assessedCloCount = clos.length - unassessedClos.length;
  const coveragePercent =
    clos.length > 0 ? Math.round((assessedCloCount / clos.length) * 100) : 0;
  const coverageComplete = clos.length > 0 && unassessedClos.length === 0;
  const gradedAssessments = activeAssessments.filter((assessment) => assessment.countsTowardGrade);
  const totalOk = gradedAssessments.length === 0 || Math.round(total) === 100;

  const openAdd = () => router.push(`/courses/${courseId}/spec/assessment/add`);
  const openEdit = (id: string) =>
    router.push(`/courses/${courseId}/spec/assessment/${id}/edit`);
  const openRubrics = () =>
    router.push(`/courses/${courseId}/spec/assessment/rubrics`);

  const duplicate = async (index: number) => {
    const src = value[index];
    if (!src) return;
    const copy: AssessmentForm = {
      ...src,
      id: globalThis.crypto.randomUUID(),
      name: `${src.name} (copy)`,
    };
    const ok = await onPersist([
      ...value.slice(0, index + 1),
      copy,
      ...value.slice(index + 1),
    ]);
    setNotice(
      ok ? `"${copy.name}" was created.` : "Could not duplicate the assessment.",
    );
  };

  const remove = async (index: number) => {
    const src = value[index];
    if (!src) return;
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Delete "${src.name}"? This can't be undone.`)
    ) {
      return;
    }
    const ok = await onPersist(value.filter((_, i) => i !== index));
    setNotice(
      ok ? `"${src.name}" was deleted.` : "Could not delete the assessment.",
    );
  };

  return (
    <CourseSpecAuthoringStack>
      <CourseSpecAuthoringHeader
        title="Assessment"
        description="Define course grading and CLO evidence while keeping grade calculation and outcome evidence explicit."
        ready={ready}
        actions={
          <>
            <Button size="sm" variant="outline" onClick={openRubrics}>
              <ClipboardList className="mr-1.5 h-4 w-4" />
              Assessment Instrument Library
            </Button>
            <Button size="sm" onClick={openAdd}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add Assessment
            </Button>
          </>
        }
      />

      {notice ? (
        <CourseSpecNotice onDismiss={() => setNotice(null)}>
          {notice}
        </CourseSpecNotice>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-foreground">
                CLO Evidence Coverage
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Based only on explicit CLO mappings on active assessments.
              </p>
            </div>
            {coverageComplete ? (
              <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" /> Complete
              </span>
            ) : null}
          </div>

          {clos.length === 0 ? (
            <CourseSpecNotice tone="warning">
              No CLOs are defined yet. Add CLOs before using assessment evidence coverage.
            </CourseSpecNotice>
          ) : (
            <>
              <div className="mt-4 flex items-end justify-between gap-4">
                <div>
                  <span className="text-2xl font-bold text-foreground">
                    {assessedCloCount}
                  </span>
                  <span className="ml-1 text-sm text-muted-foreground">
                    of {clos.length} CLO{clos.length === 1 ? "" : "s"} with evidence
                  </span>
                </div>
                <span className="text-sm font-semibold text-foreground">
                  {coveragePercent}%
                </span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-foreground transition-all"
                  style={{ width: `${coveragePercent}%` }}
                />
              </div>
              {unassessedClos.length > 0 ? (
                <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900/50 dark:bg-amber-950/30">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                    <div>
                      <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
                        CLOs without explicit assessment evidence
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {unassessedClos.map((clo) => (
                          <span
                            key={clo.id}
                            className={`inline-flex rounded-md px-1.5 py-0.5 text-xs font-medium ${cloChip(clo.code)}`}
                          >
                            {clo.code}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-xs text-muted-foreground">
                  Every CLO is covered by at least one active assessment.
                </p>
              )}
            </>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-foreground">
                Course Grade Weight
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Active graded assessments should total 100%. Formative items are excluded.
              </p>
            </div>
            {gradedAssessments.length > 0 && totalOk ? (
              <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" /> Complete
              </span>
            ) : null}
          </div>
          <div className="mt-4">
            <span
              className={`text-2xl font-bold ${totalOk ? "text-foreground" : "text-status-live"}`}
            >
              {Math.round(total * 100) / 100}%
            </span>
            <span className="ml-1 text-sm text-muted-foreground">of 100%</span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-foreground transition-all"
              style={{ width: `${Math.min(Math.max(total, 0), 100)}%` }}
            />
          </div>
          {value.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-border p-4">
              <p className="text-sm text-muted-foreground">
                Add assessments to define course grading and CLO evidence.
              </p>
            </div>
          ) : gradedAssessments.length === 0 ? (
            <p className="mt-4 text-xs text-muted-foreground">
              No active assessment currently contributes to the final course grade.
            </p>
          ) : totalOk ? (
            <p className="mt-4 text-xs text-muted-foreground">
              Local course-grade weights equal 100%.
            </p>
          ) : (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-status-live/40 bg-status-live/10 p-3">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-status-live" />
              <p className="text-xs text-status-live">
                Local course-grade weight is {Math.round(total * 100) / 100}%. It
                must total 100% across active graded assessments.
              </p>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-xl border border-border bg-card p-5">
        <div className="mb-4 flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold text-foreground">Assessment Plan</h3>
          {isTsaPilot && inactive.length > 0 ? (
            <Button size="sm" variant="outline" className="ml-auto" onClick={() => setShowInactive(!showInactive)} aria-expanded={showInactive} aria-label={`${showInactive ? "Hide" : "View"} inactive assessment records${showInactive ? " (view options)" : ""}`}>
              {showInactive ? "Hide" : "Show"} inactive ({inactive.length})
            </Button>
          ) : null}
        </div>
        {groups ? (
          <p className="mb-3 text-xs text-muted-foreground">
            Five main assessments, {activeAssessments.length} existing components. Expand a group to see its original records and actions. Group totals are summaries only, not additional grades or CLO evidence.
          </p>
        ) : null}

        {value.length === 0 ? (
          <CourseSpecEmptyState
            title="No assessments yet"
            description="Add the first assessment to define grading, schedule, SLT, rubric use, and CLO evidence."
            action={
              <Button size="sm" onClick={openAdd}>
                <Plus className="mr-1.5 h-4 w-4" /> Add your first assessment
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1240px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                  <th className="w-8 py-2 pr-2">#</th>
                  <th className="py-2 pr-3">Assessment Name</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">CLO Evidence</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3 text-center">Course Grade Weight</th>
                  <th className="py-2 pr-3 text-center">Total SLT</th>
                  <th className="py-2 pr-3">Schedule</th>
                  <th className="py-2 pr-3">Rubric</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>

              <tbody>
                {rows.map((row) => {
                  if (row.kind === "group") {
                    const { group, number } = row;
                    const isExpanded = expanded.has(group.code);
                    return (
                      <tr key={`summary-${group.code}`} className="border-b border-border bg-muted/30 align-top">
                        <td className="py-3 pr-2 text-muted-foreground">{number}</td>
                        <td className="py-3 pr-3">
                          <button type="button" aria-expanded={isExpanded} aria-label={`View ${group.code} — ${group.title} components (${isExpanded ? "collapse" : "expand"})`} onClick={() => toggleGroup(group.code)} className="flex items-start gap-2 text-left font-medium text-foreground hover:underline">
                            {isExpanded ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0" />}
                            <span>{group.code} — {group.title}<span className="block text-xs font-normal text-muted-foreground">{group.items.length} components</span></span>
                          </button>
                        </td>
                        <td colSpan={2} className="py-3 pr-3 text-xs text-muted-foreground">Component details</td>
                        <td className="py-3 pr-3 text-xs text-muted-foreground">{group.cloCodes.join(", ") || "None"}</td>
                        <td className="py-3 pr-3 text-xs text-muted-foreground">Summary only</td>
                        <td className="py-3 pr-3 text-center font-medium tabular-nums">{Math.round(group.weight * 100) / 100}%</td>
                        <td className="py-3 pr-3 text-center tabular-nums">{group.slt > 0 ? `${Math.round(group.slt * 100) / 100} h` : "Not set"}{group.incompleteSlt && group.slt > 0 ? " (partial)" : ""}</td>
                        <td className="py-3 pr-3 text-xs">{group.weeks.length ? `Weeks ${group.weeks.join(", ")}` : "—"}{group.incompleteSchedule && group.weeks.length > 0 ? " (partial)" : ""}</td>
                        <td className="py-3 pr-3 text-xs text-muted-foreground">Per component</td>
                        <td className="py-3 pr-3 text-xs text-muted-foreground">Active</td>
                        <td className="py-3 text-right text-xs text-muted-foreground">—</td>
                      </tr>
                    );
                  }
                  const { assessment, index } = row;
                  const totalSlt = assessmentSltHours(assessment);
                  const categoryLabel =
                    assessment.assessmentCategory === "final"
                      ? "Final"
                      : "Continuous";
                  return (
                    <tr
                      key={assessment.id}
                      className="border-b border-border/70 align-top"
                    >
                      <td className="py-3 pr-2 text-muted-foreground">{row.number}</td>
                      <td className="py-3 pr-3">
                        <button
                          type="button"
                          onClick={() => openEdit(assessment.id)}
                          className="text-left font-medium text-accent-foreground hover:underline"
                        >
                          {assessment.name || "Untitled"}
                        </button>
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${assessmentTypeChip(assessment.type)}`}
                        >
                          {assessment.type}
                        </span>
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                            assessment.assessmentCategory === "final"
                              ? "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300"
                              : "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300"
                          }`}
                        >
                          {categoryLabel}
                        </span>
                      </td>
                      <td className="max-w-[260px] py-3 pr-3">
                        <div className="flex flex-wrap gap-1">
                          {assessment.cloCodes.length ? (
                            assessment.cloCodes.map((code) => (
                              <span
                                key={code}
                                className={`inline-flex rounded-md px-1.5 py-0.5 text-xs font-medium ${cloChip(code)}`}
                              >
                                {code}
                              </span>
                            ))
                          ) : (
                            <span className="text-muted-foreground">None</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-xs text-muted-foreground">
                        {assessmentEvidenceLabel(assessment)}
                      </td>
                      <td className="py-3 pr-3 text-center text-foreground">
                        {!assessment.countsTowardGrade || assessment.weight === "" ? (
                          <span className="text-muted-foreground">Not graded</span>
                        ) : (
                          `${assessment.weight}%`
                        )}
                      </td>
                      <td className="py-3 pr-3 text-center">
                        {totalSlt > 0 ? (
                          <span className="font-medium tabular-nums text-foreground">
                            {totalSlt} h
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openEdit(assessment.id)}
                            className="inline-flex rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300"
                            title="Add assessment SLT for the official Section 16 table"
                          >
                            Not set
                          </button>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        {assessment.dueWeek ? (
                          <span className="text-foreground">Week {assessment.dueWeek}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        {assessment.rubricId ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                            <Check className="h-3.5 w-3.5" /> Attached
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        {assessment.status === "inactive" ? (
                          <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                            Inactive
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                            Active
                          </span>
                        )}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center justify-end gap-1">
                          <IconButton
                            label={`Edit ${assessment.name}`}
                            onClick={() => openEdit(assessment.id)}
                          >
                            <Pencil className="h-4 w-4" />
                          </IconButton>
                          <IconButton
                            label={`Duplicate ${assessment.name}`}
                            onClick={() => void duplicate(index)}
                          >
                            <Copy className="h-4 w-4" />
                          </IconButton>
                          <IconButton
                            label={`Delete ${assessment.name}`}
                            danger
                            onClick={() => void remove(index)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>

              <tfoot>
                <tr className="border-t border-border text-sm font-semibold text-foreground">
                  <td colSpan={6} className="py-2.5 pr-3">Local course-grade total</td>
                  <td
                    className={`py-2.5 pr-3 text-center ${totalOk ? "text-foreground" : "text-status-live"}`}
                  >
                    {Math.round(total * 100) / 100}%
                  </td>
                  <td className="py-2.5 pr-3 text-center tabular-nums">
                    {activeAssessments.reduce(
                      (sum, assessment) => sum + assessmentSltHours(assessment),
                      0,
                    )} h
                  </td>
                  <td colSpan={4} className="py-2.5" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {value.length > 0 ? (
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              {groups
                ? `${groups.length} main assessments · ${activeAssessments.length} active components`
                : `${rows.length} of ${value.length} assessment records shown`}
              {isTsaPilot && inactive.length > 0
                ? ` · ${inactive.length} inactive ${showInactive ? "shown" : "hidden"}`
                : ""}
            </p>
            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                totalOk
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
                  : "border-status-live/40 bg-status-live/10 text-status-live"
              }`}
            >
              <Info className="h-3.5 w-3.5 shrink-0" />
              {gradedAssessments.length === 0
                ? "No active graded assessments."
                : totalOk
                  ? "Local course-grade weights equal 100%. CLO evidence remains independent."
                  : `Local course-grade weight is ${Math.round(total * 100) / 100}% — active graded assessments must sum to 100%.`}
            </div>
          </div>
        ) : null}
      </section>
    </CourseSpecAuthoringStack>
  );
}

function IconButton({
  label,
  danger,
  onClick,
  children,
}: {
  label: string;
  danger?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border transition-colors hover:bg-muted ${
        danger
          ? "text-status-live hover:border-status-live/40"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}
