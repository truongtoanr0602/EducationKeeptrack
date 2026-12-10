import { Pencil } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { ReportDraft } from "./reporting-api";

/** The teacher's parts of page 1 (round 4, Q21): what the server marks with data-slot. */
export type Slot = "header" | "comment" | "roadmap";
const slotNames: Record<Slot, string> = {
  header: "Sửa tên, phụ huynh và biểu tượng",
  comment: "Sửa nhận xét",
  roadmap: "Sửa lộ trình",
};
const placeholders: Record<"comment" | "roadmap", string> = {
  comment: "Bấm để viết nhận xét cho phụ huynh",
  roadmap: "Bấm để viết lộ trình tháng tới",
};
const PAGE_WIDTH = 736;
type Box = { top: number; left: number; width: number; height: number };

/**
 * Page 1 of the parent report as the server renders it for the PDF and the PNG (same template, Q22), in a frame without
 * scripts. The screen reads where the teacher's slots are and puts real buttons over them; typing updates the slot text
 * in the frame at once, so the page is always what the parent will get.
 */
export function ReportPage({
  src,
  draft,
  canWrite,
  showDetail,
  sourceLinks,
  onEdit,
  inline,
}: {
  src: string;
  draft: ReportDraft;
  canWrite: boolean;
  /** Page 2 (the reconciliation detail) as well. */
  showDetail: boolean;
  sourceLinks: { attendance: string; fees: string };
  onEdit: (slot: Slot) => void;
  /** On a computer the editor opens in place, over the slot being edited (Q23). */
  inline?: { slot: Slot; editor: ReactNode };
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(PAGE_WIDTH);
  const [height, setHeight] = useState(900);
  const [slots, setSlots] = useState<Partial<Record<Slot, Box>>>({});
  const [sources, setSources] = useState<{ attendance?: Box; fees?: Box }>({});
  const [loaded, setLoaded] = useState(false);
  // The server answers with a JSON message when the page cannot be made (fees still updating, no rate yet…).
  const [problem, setProblem] = useState("");
  const [retry, setRetry] = useState(0);
  const scale = Math.min(1, width / PAGE_WIDTH);

  const measure = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (!doc?.body) return;
    const box = (el: Element | null): Box | undefined => {
      if (!el) return undefined;
      const r = el.getBoundingClientRect();
      return { top: r.top, left: r.left, width: r.width, height: r.height };
    };
    const page1 = doc.querySelector(".page1") as HTMLElement | null;
    setHeight(showDetail || !page1 ? doc.documentElement.scrollHeight : page1.offsetHeight);
    setSlots({
      header: box(doc.querySelector("[data-slot='header']")),
      comment: box(doc.querySelector("[data-slot='comment']")),
      roadmap: box(doc.querySelector("[data-slot='roadmap']")),
    });
    setSources({
      attendance: box(doc.querySelector("[data-source='attendance']")),
      fees: box(doc.querySelector("[data-source='fees']")),
    });
  }, [showDetail]);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);

  // What is typed shows on the page right away; the server's copy catches up on the next load.
  useEffect(() => {
    const doc = frame.current?.contentDocument;
    if (!loaded || !doc) return;
    for (const slot of ["comment", "roadmap"] as const) {
      const text = doc.querySelector(`[data-slot='${slot}'] .text`);
      if (!text) continue;
      const value = draft[slot].trim();
      text.textContent = value || placeholders[slot];
      text.classList.toggle("placeholder", !value);
    }
    measure();
  }, [draft, loaded, measure]);
  useEffect(() => {
    if (loaded) measure();
  }, [showDetail, loaded, measure]);

  if (problem)
    return (
      <div className="report-page-problem" role="alert">
        <p>{problem}</p>
        <button
          type="button"
          onClick={() => {
            setProblem("");
            setRetry((r) => r + 1);
          }}
        >
          Tải lại trang
        </button>
      </div>
    );
  // A slot shorter than 44px (an empty roadmap on a phone) still gets a 44px target, centred on it.
  const at = (b: Box) => {
    const height = Math.max(44, b.height * scale);
    return { top: b.top * scale - (height - b.height * scale) / 2, left: b.left * scale, width: b.width * scale, height };
  };
  return (
    <div className="report-page" ref={wrap} style={{ height: height * scale }}>
      <iframe
        ref={frame}
        title="Trang báo cáo gửi phụ huynh"
        // Same origin so the screen can read the layout; no scripts run inside (the server also forbids them).
        sandbox="allow-same-origin"
        referrerPolicy="no-referrer"
        src={retry ? `${src}${src.includes("?") ? "&" : "?"}retry=${retry}` : src}
        scrolling="no"
        style={{ width: PAGE_WIDTH, height, transform: `scale(${scale})` }}
        hidden={!!problem}
        onLoad={() => {
          const doc = frame.current?.contentDocument;
          if (doc && !doc.querySelector(".page1")) {
            let message = "Chưa dựng được trang báo cáo.";
            try {
              message = (JSON.parse(doc.body?.textContent ?? "") as { message?: string }).message ?? message;
            } catch {
              /* not JSON: keep the general message */
            }
            setProblem(message);
            setLoaded(false);
            return;
          }
          setProblem("");
          setLoaded(true);
          measure();
          // Fonts are inline; once they apply the text may reflow.
          void frame.current?.contentDocument?.fonts?.ready.then(measure);
        }}
      />
      {canWrite &&
        (Object.keys(slotNames) as Slot[]).map((slot) => {
          const b = slots[slot];
          return b && inline?.slot !== slot ? (
            <button
              key={slot}
              type="button"
              className="slot-edit"
              aria-label={slotNames[slot]}
              style={at(b)}
              onClick={() => onEdit(slot)}
            >
              <span className="slot-badge" aria-hidden="true">
                <Pencil size={14} /> Sửa
              </span>
            </button>
          ) : null;
        })}
      {sources.attendance && (
        <a className="source-link" style={{ top: sources.attendance.top * scale, left: (sources.attendance.left + sources.attendance.width) * scale }} href={sourceLinks.attendance}>
          <span>Sửa ở Điểm danh</span>
        </a>
      )}
      {sources.fees && (
        <a className="source-link" style={{ top: sources.fees.top * scale, left: (sources.fees.left + sources.fees.width) * scale }} href={sourceLinks.fees}>
          <span>Sửa ở Học phí</span>
        </a>
      )}
      {inline && slots[inline.slot] && (
        <div className="slot-inline" style={{ top: Math.max(0, slots[inline.slot]!.top * scale - 8) }}>
          {inline.editor}
        </div>
      )}
    </div>
  );
}
