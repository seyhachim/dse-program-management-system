import { describe, expect, test } from "bun:test";
import { groupPortalResources, resourceCitation, resourcePriority, resourceTypeLabel, safeResourceUrl, type PortalResource } from "./portal-course-resources-model";

function resource(id: string, resourceType: string, extras: Partial<PortalResource> = {}): PortalResource {
  return { id, resourceType, title: id, url: "", notes: "", ...extras };
}

describe("student resource categories", () => {
  test("groups all WEF-like records once without losing original order, text, or missing URLs", () => {
    const rows = [
      resource("tool", "Software"), resource("book1", "Textbook", { kind: "REQUIRED" }),
      resource("book2", "Textbook", { kind: "RECOMMENDED" }),
      resource("ref", "Online reference", { url: "https://example.org/" }),
      resource("platform", "Platform"), resource("materials", "Learning material"),
      resource("ai", "AI tool", { notes: "Optional" }), resource("unknown", "Legacy type"),
    ];
    const groups = groupPortalResources(rows);
    expect(groups.map(g => [g.id, g.items.map(r => r.id)])).toEqual([
      ["textbooks", ["book1", "book2"]], ["references", ["ref"]],
      ["tools", ["tool", "platform"]], ["materials", ["materials"]],
      ["ai", ["ai"]], ["other", ["unknown"]],
    ]);
    expect(groups.flatMap(g => g.items).length).toBe(rows.length);
    expect(groups.flatMap(g => g.items).find(r => r.id === "ai")?.notes).toBe("Optional");
    expect(groups.flatMap(g => g.items).find(r => r.id === "book2")?.url).toBe("");
  });

  test("retains legacy records, unknown types, and empty categories safely", () => {
    expect(groupPortalResources([])).toEqual([]);
    const groups = groupPortalResources([
      resource("old-link", "", { section: "Reference", url: "https://example.org" }),
      resource("old-print", "", { section: "Reference" }),
      resource("legacy-week", " WEEKLY RESOURCE "),
      resource("unknown-url", "Unexpected", { url: "https://example.org" }),
    ]);
    expect(groups.map(g => [g.id, g.items.map(r => r.id)])).toEqual([
      ["references", ["old-link", "old-print"]], ["materials", ["legacy-week"]],
      ["other", ["unknown-url"]],
    ]);
  });

  test("recognizes actual weekly-plan codes and blank-type CourseSpec references", () => {
    const groups = groupPortalResources([
      resource("book-code", "TEXTBOOK"),
      resource("book-reference", "", { section: "Reference", isbn: "9781234567890", url: "https://example.org/book" }),
      resource("print-reference", "", { section: "Reference", authors: "Example author" }),
      resource("website", "WEBSITE"),
      resource("video", "VIDEO"),
      resource("software", "SOFTWARE_TOOL"),
      resource("slides", "LECTURE_SLIDES"),
      resource("dataset", "DATASET"),
      resource("lab", "LAB_MATERIAL"),
      resource("other", "OTHER"),
    ]);
    expect(groups.map(g => [g.id, g.items.map(r => r.id)])).toEqual([
      ["textbooks", ["book-code", "book-reference"]],
      ["references", ["print-reference", "website", "video"]],
      ["tools", ["software"]],
      ["materials", ["slides", "dataset", "lab"]],
      ["other", ["other"]],
    ]);
    expect(resourceTypeLabel(resource("software", "SOFTWARE_TOOL"))).toBe("Software / tool");
    expect(resourceTypeLabel(resource("unknown", "Custom resource"))).toBe("Custom resource");
    expect(resourceTypeLabel(resource("legacy-prototype", "__proto__"))).toBe("__proto__");
  });

  test("does not invent priority or bibliography", () => {
    expect(resourcePriority(resource("a", "", { kind: "OTHER" }))).toBeNull();
    expect(resourcePriority(resource("a", ""))).toBeNull();
    expect(resourcePriority(resource("a", "", { kind: "RECOMMENDED" }))).toBe("Recommended");
    expect(resourcePriority(resource("a", "", { kind: "REQUIRED" }))).toBe("Required");
    expect(resourceCitation(resource("a", ""))).toBe("");
    expect(resourceCitation(resource("a", "", { authors: " Author ", publisher: "", year: "2024", isbn: "123" }))).toBe("Author · 2024 · ISBN 123");
  });

  test("only navigates to explicit valid HTTP(S) URLs without embedded credentials", () => {
    for (const url of ["", "javascript:alert(1)", "data:text/html,x", "//example.org", "/internal", "https://", "https:example.org", "https:///example.org", "https://example.org\\\\path", "https://user:password@example.org", "https://exa mple.org", "file:///tmp/a"]) {
      expect(safeResourceUrl(url)).toBeNull();
    }
    expect(safeResourceUrl(" https://example.org/a ")).toBe("https://example.org/a");
    expect(safeResourceUrl("http://example.org")).toBe("http://example.org/");
  });
});
