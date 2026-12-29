"use client";

import { BookOpen, ChevronDown, ExternalLink, FolderOpen, Globe, LibraryBig, Sparkles, Terminal } from "lucide-react";
import {
  groupPortalResources,
  resourceCitation,
  resourcePriority,
  resourceTypeLabel,
  safeResourceUrl,
  type PortalResource,
  type ResourceGroupId,
} from "./portal-course-resources-model";

const GROUP_ICONS = {
  textbooks: BookOpen,
  references: Globe,
  tools: Terminal,
  materials: FolderOpen,
  ai: Sparkles,
  other: LibraryBig,
} satisfies Record<ResourceGroupId, typeof BookOpen>;

export function PortalCourseResources({ resources }: { resources: readonly PortalResource[] }) {
  const groups = groupPortalResources(resources);

  return (
    <section aria-label="Learning resources" className="mx-auto w-full max-w-3xl space-y-3">
      <header className="px-1 pb-1">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">Learning resources</h2>
      </header>
      {groups.map((group, index) => {
        const Icon = GROUP_ICONS[group.id];
        return (
          <details key={group.id} open={index === 0} className="group rounded-xl border border-border bg-card">
            <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-xl px-3 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-4 [&::-webkit-details-marker]:hidden">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-primary">
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold text-foreground">{group.label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {group.items.length} {group.items.length === 1 ? "entry" : "entries"}
                </span>
              </span>
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
            </summary>
            <ul className="divide-y divide-border border-t border-border">
              {group.items.map((item) => <ResourceRow key={item.id} item={item} />)}
            </ul>
          </details>
        );
      })}
    </section>
  );
}

function ResourceRow({ item }: { item: PortalResource }) {
  const typeLabel = resourceTypeLabel(item);
  const title = item.title || typeLabel || "Untitled resource";
  const citation = resourceCitation(item);
  const priority = resourcePriority(item);
  const url = safeResourceUrl(item.url);

  return (
    <li className="flex items-start gap-3 px-3 py-3 sm:px-4">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <p className="min-w-0 [overflow-wrap:anywhere] text-sm font-medium text-foreground">{title}</p>
          {priority ? <span className="text-xs text-muted-foreground">{priority}</span> : null}
        </div>
        {citation ? <p className="[overflow-wrap:anywhere] text-xs text-muted-foreground">{citation}</p> : null}
        {typeLabel && typeLabel !== title ? <p className="[overflow-wrap:anywhere] text-xs text-muted-foreground">{typeLabel}</p> : null}
        {item.notes ? <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-xs leading-relaxed text-muted-foreground">{item.notes}</p> : null}
        {!url && item.url.trim() ? <p className="text-xs text-muted-foreground">Link unavailable</p> : null}
      </div>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${title} (opens in a new tab)`} className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-medium text-primary hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <span className="hidden sm:inline">Open</span>
          <ExternalLink aria-hidden="true" className="size-4" />
        </a>
      ) : null}
    </li>
  );
}
