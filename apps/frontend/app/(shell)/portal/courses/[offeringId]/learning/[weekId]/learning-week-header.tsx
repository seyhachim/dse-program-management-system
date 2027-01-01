"use client";

import { Maximize, Minimize, BookOpen } from "lucide-react";
import { Button } from "@dse-pms/ui";
import { useLearningFocus } from "../../../../../learning-focus-shell";
import { Topbar } from "../../../../../topbar";

export function LearningWeekHeader() {
  const { available, active, toggle } = useLearningFocus();
  return (
    <>
      {!active && <Topbar title="Weekly lesson" subtitle="Interactive Learning Hub" />}
      {available && <header className="shrink-0 border-b border-border bg-background px-3 py-2 sm:px-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <BookOpen className="h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <h1 className="truncate text-sm font-semibold sm:text-base">{active ? "Weekly lesson" : "Learning workspace"}</h1>
            {active && <span className="hidden text-xs text-muted-foreground sm:inline">Focus mode</span>}
          </div>
          <Button variant="outline" size="sm" aria-pressed={active} onClick={toggle} className="min-h-10 shrink-0">
            {active ? <Minimize className="h-4 w-4" aria-hidden="true" /> : <Maximize className="h-4 w-4" aria-hidden="true" />}
            {active ? "Exit Focus Mode" : "Enter Focus Mode"}
          </Button>
        </div>
      </header>}
    </>
  );
}
