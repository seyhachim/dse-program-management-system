import type { PortalCourseDetail } from "@dse-pms/shared-types";

export type PortalResource = PortalCourseDetail["resources"][number];

export const RESOURCE_GROUPS = [
  { id: "textbooks", label: "Textbooks" },
  { id: "references", label: "Online references" },
  { id: "tools", label: "Software & platforms" },
  { id: "materials", label: "Learning materials" },
  { id: "ai", label: "AI tools" },
  { id: "other", label: "Other resources" },
] as const;

export type ResourceGroupId = (typeof RESOURCE_GROUPS)[number]["id"];

function normalized(value?: string): string {
  return value?.trim().toLowerCase() ?? "";
}

export function resourceGroup(item: PortalResource): ResourceGroupId {
  const type = normalized(item.resourceType);
  if (["textbook", "book"].includes(type)) return "textbooks";
  if (["online reference", "online tutorial", "documentation"].includes(type)) return "references";
  if (["software", "platform", "tool", "software tool"].includes(type)) return "tools";
  if (["learning material", "learning materials", "weekly resource", "slides", "lab", "dataset", "starter code"].includes(type)) return "materials";
  if (type === "ai tool" || type === "ai tools") return "ai";
  // Generic and legacy references may have no type or link. Do not invent a
  // textbook classification or imply that a missing URL is accessible online.
  if (["reference", ""].includes(type) && safeResourceUrl(item.url)) return "references";
  return "other";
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
  if (!/^https?:\/\//i.test(url) || /[\u0000-\u0020\u007f]/.test(url)) return null;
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
