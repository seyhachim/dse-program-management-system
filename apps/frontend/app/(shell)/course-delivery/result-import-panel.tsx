"use client";

import { useRef, useState } from "react";
import type { CourseDeliveryAssessment, CourseDeliveryOffering } from "@dse-pms/shared-types";
import { Button } from "@dse-pms/ui";
import { courseDeliveryApi } from "@/lib/course-delivery";
import { createResultTemplate, previewResultImport, MAX_IMPORT_BYTES } from "@/lib/result-import";

export function ResultImportPanel({ offering, assessment, onChanged }: { offering: CourseDeliveryOffering; assessment: CourseDeliveryAssessment; onChanged: (message: string) => Promise<void> }) {
  const scope = { offeringId: offering.offeringId, assessmentId: assessment.id, roster: assessment.results };
  const [preview, setPreview] = useState<ReturnType<typeof previewResultImport> | null>(null);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  function download() {
    const url = URL.createObjectURL(new Blob([createResultTemplate(scope)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = (offering.code + "-" + offering.sectionCode + "-marks.csv").replace(/[^a-zA-Z0-9._-]/g, "_");
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function read(file?: File) {
    const id = ++request.current;
    setPreview(null); setConfirmed(false); setError("");
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv") || file.size > MAX_IMPORT_BYTES) { setError("Choose a CSV file no larger than 1 MB."); return; }
    try {
      const text = await file.text();
      if (request.current === id) setPreview(previewResultImport(text, scope));
    } catch { if (request.current === id) setError("Could not read the file."); }
  }
  async function save() {
    if (!preview?.input || !confirmed || busy) return;
    setBusy(true); setError("");
    try {
      const result = await courseDeliveryApi.importDrafts(preview.input);
      setPreview(null); setConfirmed(false);
      if (fileInput.current) fileInput.current.value = "";
      try { await onChanged(result.savedCount + " marks saved as private drafts."); }
      catch { setError("Marks were saved. Refresh the page to see them."); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not import marks. Refresh before retrying."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-xl border border-border p-4">
    <h3 className="font-semibold">Bulk import marks</h3>
    <p className="text-sm text-muted-foreground">Download the roster template, enter score and max_score in Excel, then save as CSV UTF-8. Existing marks are excluded. Leave ungraded scores blank; zero is a mark.</p>
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" onClick={download} disabled={busy}>Download CSV template</Button>
      <label className="min-w-0 text-sm">Upload completed CSV
        <input ref={fileInput} type="file" accept=".csv,text/csv" disabled={busy} onChange={e => void read(e.target.files?.[0])} className="block max-w-full text-sm"/>
      </label>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {preview && <div className="space-y-3">
      <p className="text-sm">{preview.rows.length} valid rows · {preview.skipped} blank scores skipped. Existing records remain unchanged.</p>
      {preview.errors.length > 0 && <ul role="alert" className="max-h-48 overflow-auto text-sm text-destructive list-disc pl-5">{preview.errors.map((message, i) => <li key={i}>{message}</li>)}</ul>}
      {preview.rows.length > 0 && <div className="max-h-64 overflow-auto rounded border border-border"><table className="w-full text-sm"><thead><tr><th className="p-2 text-left">Student</th><th className="p-2 text-right">Score</th></tr></thead><tbody>{preview.rows.map(row => <tr key={row.enrollmentId} className="border-t border-border"><td className="p-2 break-words">{row.studentName}</td><td className="p-2 text-right">{row.score}{preview.input && " / " + preview.input.maxScore}</td></tr>)}</tbody></table></div>}
      {preview.input && <><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)}/>I checked these marks and want to save them as private drafts.</label>
        <Button type="button" disabled={!confirmed || busy} onClick={() => void save()}>{busy ? "Saving…" : "Save drafts"}</Button></>}
    </div>}
    <p className="text-xs text-muted-foreground">Nothing is published by this import. Use the existing publication workflow after review.</p>
  </section>;
}
