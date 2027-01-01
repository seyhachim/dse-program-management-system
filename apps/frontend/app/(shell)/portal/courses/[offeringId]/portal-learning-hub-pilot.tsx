"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, BookOpen } from "lucide-react";
import type { LearningHubStudentWeek, PortalCourseDetail } from "@dse-pms/shared-types";
import { Button } from "@dse-pms/ui";
import { learningHubIndexHref, learningHubWeekHref, resolveLearningHubWeek } from "@/lib/learning-hub-pilot";
import { studentPortalApi } from "@/lib/student-portal";
import { PortalError, PortalLoading, usePortalData } from "../../portal-state";
import { learningHubApi } from "@/lib/learning-hub-api";

import { SelfPacedLesson } from "./portal-self-paced-lesson";
const failure = (error: unknown) => error instanceof Error ? error.message : "Learning Hub request failed";

const linkClass = "inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function PortalLearningHubPilot({ course }: { course: PortalCourseDetail }) {
  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <div>
        <h3 className="text-lg font-semibold">Interactive Learning Hub</h3>
        <p className="mt-1 text-sm text-muted-foreground">Choose a teaching week. Formative readiness and practice do not affect grades, attendance or formal CLO attainment.</p>
      </div>
      <ol className="grid gap-2 sm:grid-cols-2">
        {course.weeks.map((week) => (
          <li key={week.id} className="min-w-0">
            <Link href={learningHubWeekHref(course.offeringId, week.id)} prefetch={false}
              className="flex h-full items-start gap-3 rounded-xl border border-border p-3 hover:border-primary/50 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><BookOpen className="h-5 w-5" aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-primary">Week {week.week}</p>
                <h4 className="mt-1 break-words text-sm font-semibold">{week.topic || "Topic to be announced"}</h4>
                {week.cloCodes.length > 0 && <p className="mt-1 break-words text-xs text-muted-foreground">{week.cloCodes.join(" · ")}</p>}
              </div>
              <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function PortalLearningHubWeek({ offeringId, weekId }: { offeringId: string; weekId: string }) {
  // Never accept an arbitrary URL as an API path. Real Prisma IDs and isolated
  // browser fixture IDs both use this character set.
  const load = useCallback(() => {
    if (!/^[A-Za-z0-9_-]+$/.test(offeringId)) return Promise.reject(new Error("Invalid course"));
    return studentPortalApi.course(offeringId);
  }, [offeringId]);
  const { data, loading, error } = usePortalData(load);
  if (loading) return <PortalLoading />;
  if (error || !data || data.offeringId !== offeringId) return <PortalError message={error ?? "Could not load course"} />;

  const resolved = resolveLearningHubWeek(data, weekId, process.env.NEXT_PUBLIC_LEARNING_HUB_PILOT_OFFERING_ID);
  if (!resolved) return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link href={learningHubIndexHref(offeringId)} className={linkClass}><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Learning</Link>
      <PortalError message="This weekly lesson is unavailable for your course." />
    </div>
  );

  const { week, previous, next } = resolved;
  return (
    <article className="mx-auto w-full max-w-6xl space-y-4">
      <Link href={learningHubIndexHref(offeringId)} className={linkClass}><ArrowLeft className="h-4 w-4" aria-hidden="true" /> All weeks</Link>
      <header className="space-y-2 rounded-xl border border-border bg-card p-3 sm:p-5">
        <p className="break-words text-sm font-medium text-muted-foreground">{data.code} · Class {data.sectionCode} · {data.title}</p>
        <h2 className="break-words text-lg font-bold tracking-tight sm:text-xl">Week {week.week} · {week.topic || "Topic to be announced"}</h2>
        {week.cloCodes.length > 0 && <p className="break-words text-sm text-muted-foreground">Published week CLO references: {week.cloCodes.join(", ")}</p>}
        {week.learningOutcomes.length > 0 && <details><summary className="min-h-9 cursor-pointer text-sm font-semibold text-sky-800 dark:text-sky-300">Learning objectives</summary><ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{week.learningOutcomes.map((outcome, i) => <li key={i}>{outcome}</li>)}</ul></details>}
      </header>
      <section aria-label="Interactive Learning Hub" className="space-y-4">
        <p className="text-xs leading-relaxed text-muted-foreground">Self-paced formative learning. Quiz and practice do not affect grades, attendance or formal CLO attainment.</p>
        <WeekLoader key={offeringId + ":" + week.id} offeringId={offeringId} weekId={week.id} />
      </section>
      <nav aria-label="Teaching week navigation" className="flex flex-wrap justify-between gap-2">
        {previous ? <Link href={learningHubWeekHref(offeringId, previous.id)} prefetch={false} className={linkClass}><ChevronLeft className="h-4 w-4" aria-hidden="true" /> Previous: Week {previous.week}</Link> : <span />}
        {next && <Link href={learningHubWeekHref(offeringId, next.id)} prefetch={false} className={linkClass}>Next: Week {next.week} <ChevronRight className="h-4 w-4" aria-hidden="true" /></Link>}
      </nav>
    </article>
  );
}

function WeekLoader({ offeringId, weekId }: { offeringId: string; weekId: string }) {
  const [data, setData] = useState<LearningHubStudentWeek | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let live = true;
    learningHubApi.week(offeringId, weekId).then((result) => { if (live) { setData(result); setError(""); } }).catch((reason: unknown) => { if (live) setError(failure(reason)); });
    return () => { live = false; };
  }, [offeringId, weekId, refresh]);
  if (error) return <div role="alert" className="space-y-2 rounded-lg border border-border p-4"><p className="text-sm">{error}</p><Button variant="outline" onClick={() => { setError(""); setData(null); setRefresh((n) => n + 1); }}>Retry</Button></div>;
  if (!data) return <p role="status" className="text-sm text-muted-foreground">Loading the published lesson…</p>;
  if (!data.lesson) return <div className="rounded-lg bg-muted/40 p-4 text-sm">No interactive lesson is available for this week yet (not published or not open). Follow the published plan and your lecturer’s instructions.</div>;
  return <SelfPacedLesson key={data.lesson.id} offeringId={offeringId} data={data} onChange={setData} onReload={() => { setData(null); setRefresh((n) => n + 1); }} />;
}

