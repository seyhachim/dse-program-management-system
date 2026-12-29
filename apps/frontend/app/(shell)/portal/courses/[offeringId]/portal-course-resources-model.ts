import type { PortalCourseDetail } from "@dse-pms/shared-types";

export type PortalResource = PortalCourseDetail["resources"][number];

export const RESOURCE_GROUPS = [
  { id: "textbooks", label: "Textbooks & books" },
  { id: "references", label: "References & online resources" },
  { id: "tools", label: "Software & platforms" },
  { id: "materials", label: "Learning materials" },
  { id: "ai", label: "AI tools" },
  { id: "other", label: "Other resources" },
] as const;

export type ResourceGroupId = (typeof RESOURCE_GROUPS)[number]["id"];

function normalized(value?: string): string {
  return value?.trim().toLowerCase() ?? "";
}

// The weekly-plan authoring form stores uppercase codes, while manually
// entered resources/imports may use human-readable labels. Normalize for
// display grouping only; keep the original resource and approved spec intact.
function normalizedType(value?: string): string {
  return normalized(value).replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

export function resourceGroup(item: PortalResource): ResourceGroupId {
  const type = normalizedType(item.resourceType);
  if (["textbook", "book", "textbook / book", "textbooks"].includes(type)) return "textbooks";
  if (["online reference", "online references", "online tutorial", "documentation", "website", "website / online resource", "online resource", "video", "youtube / video"].includes(type)) return "references";
  if (["software", "platform", "tool", "software tool", "software / tool", "software & platforms"].includes(type)) return "tools";
  if (["learning material", "learning materials", "weekly resource", "slides", "lecture slides", "lab", "lab material", "dataset", "starter code", "notebook"].includes(type)) return "materials";
  if (type === "ai tool" || type === "ai tools") return "ai";

  // CourseSpec references have an intentionally blank resourceType. An ISBN
  // is explicit book metadata; other references may be printed or online.
  // A missing link must never be presented as an accessible online document.
  if (["reference", ""].includes(type)) {
    if (item.isbn?.trim()) return "textbooks";
    if (type === "reference" || normalized(item.section) === "reference" || safeResourceUrl(item.url)) return "references";
  }
  return "other";
}

const RESOURCE_CODE_LABELS = new Map<string, string>([
  ["LECTURE_SLIDES", "Lecture slides"],
  ["TEXTBOOK", "Textbook / book"],
  ["DATASET", "Dataset"],
  ["VIDEO", "Video"],
  ["WEBSITE", "Website / online resource"],
  ["SOFTWARE_TOOL", "Software / tool"],
  ["LAB_MATERIAL", "Lab material"],
  ["OTHER", "Other"],
]);

export function resourceTypeLabel(item: PortalResource): string {
  return RESOURCE_CODE_LABELS.get(item.resourceType) ?? item.resourceType;
}

export function groupPortalResources(resources: readonly PortalResource[]) {
  const buckets = new Map<ResourceGroupId, PortalResource[]>();
  for (const item of resources) {
    const group = resourceGroup(item);
    const existing = buckets.get(group);
    if (existing) existing.push(item);
    else buckets.set(group, [item]);
  }
  return RESOURCE_GROUPS.flatMap((group) => {
    const items = buckets.get(group.id);
    return items?.length ? [{ ...group, items }] : [];
  });
}

export function resourcePriority(item: PortalResource): "Required" | "Recommended" | null {
  if (normalized(item.kind) === "required") return "Required";
  if (normalized(item.kind) === "recommended") return "Recommended";
  return null;
}

export function safeResourceUrl(value: string): string | null {
  const url = value.trim();
  if (!/^https?:\/\/[^/?#]/i.test(url) || /[\s\u0000-\u001f\u007f\\]/.test(url)) return null;
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function resourceCitation(item: PortalResource): string {
  return [item.authors, item.publisher, item.year, item.isbn?.trim() ? `ISBN ${item.isbn.trim()}` : ""]
    .filter((value): value is string => Boolean(value?.trim()))
    .map((value) => value.trim())
    .join(" · ");
}
