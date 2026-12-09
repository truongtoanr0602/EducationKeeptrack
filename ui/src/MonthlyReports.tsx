import { MonthStepper } from "./ui/month-stepper";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { notify } from "./ui/notify";
import type { Student } from "./roster-api";
import { reportPath, type ExportCommand, type MonthlyExport, type MonthlyPreview, type ReportDraft } from "./reporting-api";
import { ReportDraftForm } from "./ReportDraftForm";
import { ReportPreview } from "./ReportPreview";
import { ReportExports } from "./ReportExports";
import { classHref } from "./router";
import { formatMonth } from "./format-date";
import { Popup } from "./ui/popup";

export function MonthlyReports({ classId, students, canWrite, onDenied }: { classId: string; students: Student[]; canWrite: boolean; onDenied: (error: ApiError) => void }) {
  const query = new URLSearchParams(location.search);
  const ownQuery = query.get("reportClass") === classId;
  const [studentId, setStudentId] = useState(ownQuery ? query.get("reportStudent") ?? "" : "");
  const [month, setMonth] = useState(ownQuery && /^\d{4}-\d{2}$/.test(query.get("reportMonth") ?? "") ? query.get("reportMonth")! : new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).slice(0, 7));
  const selected = students.some(s => s.id === studentId) ? studentId : students[0]?.id ?? "";
  useEffect(() => {
    if (!selected) return;
    const url = new URL(location.href); url.searchParams.set("reportClass", classId); url.searchParams.set("reportStudent", selected); url.searchParams.set("reportMonth", month);
    history.replaceState(null, "", url);
  }, [classId, selected, month]);
  // Where each student's report stands this month (round 3, Q17): written, exported as PDF, or not started.
  const [states, setStates] = useState<Record<string, "none" | "written" | "exported">>({});
  const [statesFor, setStatesFor] = useState("");
  useEffect(() => {
    let live = true;
    const key = `${classId}/${month}/${selected}`;
    void Promise.all(students.map(async s => {
      const p = reportPath(classId, s.id, month);
      try {
        const [d, x] = await Promise.all([api<ReportDraft>(p + "/draft"), api<MonthlyExport[]>(p + "/exports")]);
        return [s.id, x.some(e => e.state === "ready") ? "exported" : d.comment.trim() || d.roadmap.trim() ? "written" : "none"] as const;
      } catch { return [s.id, "none"] as const; }
    })).then(list => { if (live) { setStates(Object.fromEntries(list)); setStatesFor(key); } });
    return () => { live = false; };
    // Re-read when the teacher moves to another student: the one just left may have been written.
  }, [classId, month, students, selected]);
  const stateText = { none: "Chưa soạn", written: "Đã soạn", exported: "Đã xuất PDF" } as const;
  const at = students.findIndex(s => s.id === selected);
  const next = at >= 0 && at < students.length - 1 ? students[at + 1] : null;
  return <section className="monthly-reports" aria-label="Báo cáo PDF tháng">
    <h2 className="sr-only">Báo cáo PDF tháng</h2>
    <div className="report-scope sticky-scope">
      <label>Học sinh báo cáo<select value={selected} onChange={e => setStudentId(e.target.value)}>{students.map(s => <option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
      <MonthStepper label="Tháng báo cáo" value={month} onChange={setMonth} />
    </div>
    {students.length > 1 && statesFor && <details className="report-progress">
      <summary>
        {Object.values(states).filter(s => s !== "none").length}/{students.length} em đã soạn báo cáo tháng {formatMonth(month)}
      </summary>
      <ul aria-label="Báo cáo từng em">
        {students.map(s => <li key={s.id}>
          <button type="button" aria-current={s.id === selected ? "true" : undefined} onClick={() => setStudentId(s.id)}>
            <span>{s.name}</span>
            <span className={`report-state ${states[s.id] ?? "none"}`}>{stateText[states[s.id] ?? "none"]}</span>
          </button>
        </li>)}
      </ul>
    </details>}
    {selected ? <ReportEditor key={`${classId}/${selected}/${month}`} path={reportPath(classId, selected, month)} classId={classId} canWrite={canWrite} onDenied={onDenied}
      next={next ? { name: next.name, go: () => { setStudentId(next.id); window.scrollTo({ top: 0 }); } } : null} /> : <p>Thêm học sinh vào lớp để lập báo cáo.</p>}
  </section>;
}

function ReportEditor({ path, classId, canWrite, onDenied, next }: { path: string; classId: string; canWrite: boolean; onDenied: (error: ApiError) => void; next: { name: string; go: () => void } | null }) {
  const [draft, setDraft] = useState<ReportDraft | null>(null);
  const [saved, setSaved] = useState("");
  const [preview, setPreview] = useState<MonthlyPreview | null>(null);
  const [exports, setExports] = useState<MonthlyExport[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const command = useRef<ExportCommand | null>(null);
  const inFlight = useRef(false);
  const dirty = !!draft && JSON.stringify(draft) !== saved;
  const [autoNote, setAutoNote] = useState("");
  const autoBusy = useRef(false);
  useEffect(() => {
    if (!draft || !dirty || !canWrite || busy || uncertain) return;
    const timer = window.setTimeout(() => {
      if (inFlight.current || autoBusy.current) return;
      autoBusy.current = true;
      const sent = draft;
      setAutoNote("Đang lưu…");
      api<ReportDraft>(path + "/draft", "PUT", sent)
        .then((result) => {
          // Keep whatever was typed while saving; take only the new version.
          setDraft((current) => (current ? { ...current, version: result.version } : current));
          setSaved(JSON.stringify({ ...sent, version: result.version }));
          setPreview(null);
          setAutoNote(`Đã tự lưu lúc ${new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`);
        })
        .catch((e) => {
          setAutoNote("");
          setError(
            e instanceof ApiError && e.status === 409
              ? "Báo cáo vừa được sửa ở nơi khác. Nội dung bạn gõ vẫn còn: tải lại trang để xem bản mới, hoặc chép nội dung ra trước."
              : "Chưa tự lưu được. Nội dung vẫn còn trên trang; bấm Lưu bản nháp báo cáo để thử lại.",
          );
          if (e instanceof ApiError) onDenied(e);
        })
        .finally(() => {
          autoBusy.current = false;
        });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [draft, dirty, canWrite, busy, uncertain, path, onDenied]);
  useEffect(() => {
    let live = true;
    void Promise.all([api<ReportDraft>(path + "/draft"), api<MonthlyExport[]>(path + "/exports")]).then(([value, items]) => {
      if (live) { setDraft(value); setSaved(JSON.stringify(value)); setExports(items); }
    }).catch(e => { if (live) { setError(e instanceof Error ? e.message : "Không thể tải báo cáo."); if (e instanceof ApiError) onDenied(e); } });
    return () => { live = false; };
  }, [path, onDenied]);
  async function act(work: () => Promise<void>) {
    if (inFlight.current) return; inFlight.current = true; setBusy(true); setError("");
    try { await work(); } catch (e) {
      setError(e instanceof ApiError && e.errors ? Object.values(e.errors).flat().join(" ") : e instanceof Error ? e.message : "Không thể hoàn tất báo cáo.");
      if (e instanceof ApiError) onDenied(e);
    } finally { inFlight.current = false; setBusy(false); }
  }
  async function save() {
    // A save already on its way carries this text; a second one with the same version would conflict.
    if (!draft || !canWrite || autoBusy.current) return;
    const result = await api<ReportDraft>(path + "/draft", "PUT", draft);
    setDraft(result); setSaved(JSON.stringify(result)); setPreview(null); notify.success("Đã lưu bản nháp báo cáo.");
  }
  async function showPreview() {
    if (dirty || uncertain) return;
    await capture();
    setPreviewOpen(true);
  }
  async function capture() {
    if (dirty || uncertain) return;
    setPreview(await api<MonthlyPreview>(path + "/previews", "POST", {})); command.current = null;
  }
  async function exportPdf() {
    if (!preview || dirty) return;
    command.current ??= { previewId: preview.id, draftVersion: preview.draftVersion, idempotencyKey: crypto.randomUUID() };
    try {
      const item = await api<MonthlyExport>(path + "/exports", "POST", command.current);
      command.current = null; setUncertain(false); setExports(items => [item, ...items.filter(x => x.id !== item.id)]); notify.success("Đã xuất PDF báo cáo", { description: "Bản PDF nằm trong kho riêng tư, mục “Các bản xuất đã lưu” bên dưới." }); setPreviewOpen(false);
      // The list carries which saved PDFs are now outdated; the export response does not.
      try { setExports(await api<MonthlyExport[]>(path + "/exports")); } catch { /* the saved export is already shown */ }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.message !== "export-in-progress") { command.current = null; setUncertain(false); setPreview(null); }
      else setUncertain(true);
      throw e;
    }
  }
  async function recheck() { setExports(await api<MonthlyExport[]>(path + "/exports")); }
  async function download(id: string, image = false) {
    const link = await api<{ url: string; imageUrl: string | null }>(`${path}/exports/${id}/download-link`, "POST", {});
    const anchor = document.createElement("a"); anchor.href = image && link.imageUrl ? link.imageUrl : link.url; anchor.download = ""; anchor.referrerPolicy = "no-referrer"; document.body.append(anchor); anchor.click(); anchor.remove();
  }
  if (!draft) return error ? <p role="alert" className="error">{error}</p> : <p>Đang tải bản nháp báo cáo…</p>;
  return <>
    {!canWrite && <p className="notice">Bản đã lưu vẫn được xem trước, xuất và tải. Nội dung báo cáo hiện chỉ đọc.</p>}
    {error && <p role="alert" className="error">{error}</p>}
    <ReportDraftForm draft={draft} path={path} disabled={!canWrite || busy || uncertain} dirty={dirty} onChange={value => { setDraft(value); setPreview(null); }} onSave={() => void act(save)} />
    <p className="report-autosave" role="status">{autoNote}</p>
    {dirty && <p className="notice">Nội dung sẽ tự lưu sau vài giây; xem trước và xuất PDF mở lại khi đã lưu.</p>}
    {uncertain && <p className="notice">Lệnh xuất chưa rõ kết quả. Thử lại cùng lệnh để tránh xuất trùng.</p>}
    <div className="roster-actions report-actions">
      <button disabled={busy || dirty || uncertain} onClick={() => void act(showPreview)}>Xem trước báo cáo</button>
      <button disabled={busy || dirty || !preview} onClick={() => void act(exportPdf)}>{uncertain ? "Thử lại lệnh xuất" : "Xuất PDF"}</button>
      <a className="button-link" href={classHref(classId, "tuition")}>Đối chiếu học phí</a>
      {next && <button className="primary" disabled={busy} onClick={() => void act(async () => { if (dirty && canWrite) await save(); next.go(); })}>
        {dirty && canWrite ? "Lưu và sang" : "Sang"} em tiếp theo: {next.name}
      </button>}
    </div>
    {previewOpen && preview && <Popup open wide title="Xem trước báo cáo" locked={busy || uncertain} onOpenChange={next => { if (!next) setPreviewOpen(false); }}
      footer={<button className="primary" disabled={busy || dirty || !preview} onClick={() => void act(exportPdf)}>{uncertain ? "Thử lại lệnh xuất" : "Xuất PDF"}</button>}>
      {error && <p role="alert" className="error">{error}</p>}
      {uncertain && <p className="notice">Lệnh xuất chưa rõ kết quả. Thử lại cùng lệnh để tránh xuất trùng.</p>}
      <ReportPreview preview={preview} path={path} />
    </Popup>}
    <ReportExports items={exports} busy={busy} canUpdate={!dirty && !uncertain} onDownload={id => void act(() => download(id))} onDownloadImage={id => void act(() => download(id, true))} onRecheck={() => void act(recheck)} onUpdate={() => void act(showPreview)} />
  </>;
}

