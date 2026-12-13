import { MonthStepper } from "./ui/month-stepper";
import { BarChart3, ChevronLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { Menu } from "./ui/menu";
import { loadMonth } from "./reports-api";
import { formatMonth } from "./format-date";
import { useEffect, useState } from "react";
import { api, type Me, type TeacherClass } from "./api";
import { useAccess } from "./access";
import { loadDebts, type DebtItem, type DebtsView } from "./billing-api";
import { useSwr } from "./swr";
import { ReceiptForm } from "./ReceiptForm";
import { today, type Student } from "./roster-api";
import { money } from "./tuition-api";
import { feesBasis, receivedBasis } from "./stats-api";
import { classHref, href } from "./router";
import { downloadFile, monthlyReportFile, zaloUrl } from "./share-report";
import { Popup } from "./ui/popup";
import { PaymentSheet } from "./PaymentSheet";
import { Loading } from "./ui/loading";
import { BulkReceipt } from "./BulkReceipt";

const PAGE_SIZE = 20;
const notReady: Record<string, string> = {
  pending: "đang cập nhật học phí",
  "missing-rate": "thiếu đơn giá",
  "needs-review": "có tiền cần đối chiếu",
};

// "Học phí" (was "Hóa đơn"): who still owes tuition across every class, with a one-step way to record money received.
// Corrections, reserves and QR instructions stay on the class tuition screen, linked from each row.
export function Billing({ me, classes }: { me: Me; classes: TeacherClass[] }) {
  const { canWrite, denied } = useAccess(me);
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [classId, setClassId] = useState("");
  const [page, setPage] = useState(1);
  const [show, setShow] = useState<"owing" | "all">("owing");
  // The student whose payment history is open.
  const [historyFor, setHistoryFor] = useState<DebtItem | null>(null);
  // The row the receipt popup was opened from. Kept as a copy: a reload may drop the row once it is paid.
  const [receiptFor, setReceiptFor] = useState<DebtItem | null>(null);
  const [receiptLocked, setReceiptLocked] = useState(false);
  // Students ticked for "Ghi nhận đã thu" in one go; kept as copies so paging does not drop them.
  const [picked, setPicked] = useState<Map<string, DebtItem>>(new Map());
  const [bulkOpen, setBulkOpen] = useState(false);
  // Ticking several students is for "thu đủ nhiều em một lần"; the boxes only show after "Chọn nhiều".
  const [choosing, setChoosing] = useState(false);
  // The month in three plain numbers (round 3, Q2 and Q8): what the month's lessons cost, what came in, what is owed.
  const { data: figures, reload: reloadFigures } = useSwr(`month:${month}`, () => loadMonth(month));
  const monthMoney = figures?.[1];
  const toggle = (key: string, item: DebtItem) =>
    setPicked((current) => {
      const next = new Map(current);
      if (next.has(key)) next.delete(key);
      else next.set(key, item);
      return next;
    });
  const [sharing, setSharing] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<Record<string, string>>({});
  // The parent's Zalo link, shown once the PDF is on the device: a real link the teacher clicks, so no tab is
  // opened ahead of time and left blank while the PDF is being made.
  const [zaloFor, setZaloFor] = useState<Record<string, string>>({});
  // The contact phone of a profile is the parent's number: it opens the right Zalo chat.
  const { data: students } = useSwr<Student[]>("students", () =>
    api<Student[]>("/students"),
  );
  const {
    data: view,
    error: failure,
    reload: reloadDebts,
  } = useSwr<DebtsView>(`debts:${month}:${classId}:${page}:${show}`, () =>
    loadDebts(month, classId, page, PAGE_SIZE, show),
  );
  // Money recorded here changes the figures on top as well as the list.
  const load = () => {
    void reloadFigures();
    return reloadDebts();
  };
  const error = failure
    ? failure instanceof Error
      ? failure.message
      : "Không thể tải công nợ."
    : "";
  useEffect(() => {
    if (failure) denied(failure);
  }, [failure, denied]);

  // "zalo" downloads the picture of page 1 and then offers the parent's chat; "image" and "pdf" only download.
  async function prepare(item: DebtItem, key: string, kind: "pdf" | "image" | "zalo") {
    const zalo = kind === "zalo";
    setSharing(`${key}:${kind}`);
    setShareNote((n) => ({ ...n, [key]: "" }));
    setZaloFor(({ [key]: _, ...rest }) => rest);
    try {
      const file = await monthlyReportFile(
        item.classId,
        item.studentId,
        month,
        item.name,
        kind !== "pdf",
      );
      downloadFile(file);
      if (zalo)
        setZaloFor((z) => ({
          ...z,
          [key]: zaloUrl(students?.find((s) => s.id === item.studentId)?.phone),
        }));
      setShareNote((n) => ({
        ...n,
        [key]: zalo
          ? file.type === "image/png"
            ? "Đã tải ảnh báo cáo về máy. Mở Zalo của phụ huynh rồi gửi ảnh vừa tải."
            : "Đã tải PDF về máy. Mở Zalo của phụ huynh rồi đính kèm file vừa tải."
          : file.type === "image/png"
            ? "Đã tải ảnh báo cáo về máy."
            : "Đã tải PDF về máy.",
      }));
    } catch (e) {
      setShareNote((n) => ({
        ...n,
        [key]: e instanceof Error ? e.message : "Không thể chuẩn bị báo cáo.",
      }));
      denied(e);
    } finally {
      setSharing(null);
    }
  }
  const warnings = (view?.classes ?? []).filter((c) => c.status !== "ready");
  const chosenClass = classes.find((c) => c.id === classId);
  const pages = view ? Math.max(1, Math.ceil(view.count / view.pageSize)) : 1;
  return (
    <>
      <div className="page-heading compact">
        <div>
          <h1>Học phí</h1>
        </div>
        {/* On a phone Thống kê has no tab of its own (round 4, Q5): it opens from here and from Hôm nay. */}
        <a className="button-link" href={href({ name: "stats" })}>
          <BarChart3 size={18} aria-hidden="true" /> Thống kê
        </a>
      </div>
      <div className="billing-filters">
        <MonthStepper
          label="Tháng"
          value={month}
          onChange={(next) => {
            setMonth(next);
            setPage(1);
            // Debts belong to the month: a tick made for another month would record the wrong amount.
            setPicked(new Map());
          }}
        />
        {classes.length > 8 && (
        <label className="field">
          Lớp
          <select
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tất cả lớp</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        )}
      </div>
      {classes.length > 1 && classes.length <= 8 && (
        <div className="filter-chips class-chips" role="group" aria-label="Lớp">
          {[{ id: "", name: "Tất cả" }, ...classes].map((c) => (
            <button
              key={c.id}
              type="button"
              className="filter-chip"
              aria-pressed={classId === c.id}
              onClick={() => {
                setClassId(c.id);
                setPage(1);
              }}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}
      {/* The class's own fee settings (rate, reconciliation, payment details) belong to the class, not to one student. */}
      {chosenClass && (
        <div className="class-fee-strip">
          <span>
            <strong>{chosenClass.name}</strong>: đơn giá, đối chiếu và thông tin nhận tiền
          </span>
          <a className="button-link" href={classHref(chosenClass.id, "tuition")}>
            Học phí cả lớp
          </a>
        </div>
      )}
      {monthMoney && (
        <ul className="money-figures" aria-label={`Học phí tháng ${formatMonth(month)}`}>
          <li>
            <span>Học phí tháng {formatMonth(month)}</span>
            <strong>{money(monthMoney.feesVnd)}</strong>
            <small>{feesBasis(month === today().slice(0, 7))}</small>
          </li>
          <li>
            <span>Đã nhận trong tháng {formatMonth(month)}</span>
            <strong className="is-in">{money(monthMoney.receivedVnd)}</strong>
            <small>{receivedBasis}</small>
          </li>
          <li>
            <span>Còn nợ đến hôm nay</span>
            <strong className="is-owed">{money(monthMoney.debtVnd)}</strong>
            <small>Tất cả các tháng</small>
          </li>
        </ul>
      )}
      <div className="segmented" role="group" aria-label="Hiển thị">
        {(
          [
            ["owing", "Còn nợ"],
            ["all", "Tất cả học sinh"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={show === value}
            onClick={() => {
              setShow(value);
              setPage(1);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!view && !error && <Loading />}
      {view && (
        <>
          <div className="billing-total-row">
            <p className="billing-total" role="status">
              Còn nợ <strong>{money(view.totalDebtVnd)}</strong> · {view.count}{" "}
              học sinh{show === "all" ? " trong danh sách" : " còn nợ"}
            </p>
            {canWrite && view.items.some((x) => x.totalDebtVnd !== "0") && (
              <button
                type="button"
                aria-pressed={choosing}
                onClick={() => {
                  if (choosing) setPicked(new Map());
                  setChoosing(!choosing);
                }}
              >
                {choosing ? "Xong chọn" : "Chọn nhiều"}
              </button>
            )}
          </div>
          {warnings.length > 0 && (
            // One line however many classes are affected: a list of warnings pushed the students off the screen.
            <details className="notice billing-warnings">
              <summary>
                {warnings.length} lớp chưa đủ số liệu học phí: số nợ có thể
                chưa đầy đủ.
              </summary>
              <ul>
                {warnings.map((c) => (
                  <li key={c.classId}>
                    <a href={classHref(c.classId, "tuition")}>{c.className}</a>
                    : {notReady[c.status] ?? c.status}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {canWrite && picked.size > 0 && (
            <div
              className="bulk-bar"
              role="group"
              aria-label="Học sinh đã chọn"
            >
              <span>
                Đã chọn <strong>{picked.size}</strong> ·{" "}
                {money(
                  [...picked.values()]
                    .reduce((sum, x) => sum + BigInt(x.totalDebtVnd), 0n)
                    .toString(),
                )}
              </span>
              <button type="button" onClick={() => setPicked(new Map())}>
                Bỏ chọn
              </button>
              <button
                type="button"
                className="primary"
                aria-haspopup="dialog"
                onClick={() => setBulkOpen(true)}
              >
                Ghi nhận đã thu đủ ({picked.size})
              </button>
            </div>
          )}
          {view.items.length === 0 && (
            <section className="empty">
              <h2>{show === "all" ? "Chưa có học sinh" : "Không có khoản nợ"}</h2>
              <p>
                {show === "all"
                  ? "Lớp đang chọn chưa có học sinh nào."
                  : "Tất cả học sinh đã trả đủ học phí."}
              </p>
              {show === "owing" && (
                <button type="button" onClick={() => setShow("all")}>
                  Xem tất cả học sinh
                </button>
              )}
            </section>
          )}
          {/* Column names of the table a wide screen draws from the rows (decorative: each cell is labelled). */}
          {view.items.length > 0 && (
            <div className="billing-head" aria-hidden="true">
              <span>Học sinh</span>
              <span>Nợ tháng này</span>
              <span>Nợ cũ</span>
              <span>Tổng còn nợ</span>
              <span />
            </div>
          )}
          <ul
            className="billing-list"
            aria-label={show === "all" ? "Học sinh" : "Học sinh còn nợ"}
          >
            {view.items.map((item) => {
              const key = `${item.classId}/${item.studentId}`;
              const ready =
                view.classes.find((c) => c.classId === item.classId)?.status ===
                "ready";
              const paid = item.totalDebtVnd === "0";
              return (
                <li key={key} className="billing-card">
                  <div className="billing-row">
                    {choosing && canWrite && ready && !paid && (
                      <input
                        type="checkbox"
                        className="billing-pick"
                        aria-label={`Chọn ${item.name} (${item.className})`}
                        checked={picked.has(key)}
                        onChange={() => toggle(key, item)}
                      />
                    )}
                    {/* The name opens the student page (round 3, Q7): contact, fees, reports of every class. */}
                    <a className="billing-who" href={href({ name: "student", studentId: item.studentId })}>
                      <strong>{item.name}</strong>
                      <span>{item.className}</span>
                    </a>
                    {/* Wide screens show the split as table columns; a phone shows the total only. */}
                    <span className="billing-split" aria-label={`Nợ tháng này ${money(item.currentDebtVnd)}, nợ cũ ${money(item.oldDebtVnd)}`}>
                      <span>{money(item.currentDebtVnd)}</span>
                      <span>{item.oldDebtVnd === "0" ? "—" : money(item.oldDebtVnd)}</span>
                    </span>
                    <span className={paid ? "billing-debt is-paid" : "billing-debt"}>
                      {paid ? "Đã đủ" : money(item.totalDebtVnd)}
                    </span>
                    <div className="billing-actions">
                    {!paid && (
                      <button
                        aria-haspopup="dialog"
                        className="billing-pay"
                        disabled={!canWrite || !ready}
                        aria-label={`Thu tiền ${item.name}`}
                        onClick={() => setReceiptFor(item)}
                      >
                        Thu tiền
                      </button>
                    )}
                    <button
                      className="quiet billing-zalo"
                      disabled={sharing !== null}
                      aria-label={`Gửi Zalo cho phụ huynh ${item.name}`}
                      onClick={() => void prepare(item, key, "zalo")}
                    >
                      {sharing === `${key}:zalo` ? "Đang chuẩn bị…" : "Gửi Zalo"}
                    </button>
                    {/* The rest is about this student only; the class's fee settings sit above the list. */}
                    <Menu
                      label={`Thêm cho ${item.name}`}
                      className="billing-more"
                      trigger={<MoreHorizontal size={20} aria-hidden="true" />}
                    >
                    <button
                      aria-haspopup="dialog"
                      onClick={() => setHistoryFor(item)}
                    >
                      Các lần thu
                    </button>
                    <button
                      disabled={sharing !== null}
                      onClick={() => void prepare(item, key, "image")}
                    >
                      {sharing === `${key}:image` ? "Đang chuẩn bị ảnh…" : "Tải ảnh báo cáo"}
                    </button>
                    <button
                      disabled={sharing !== null}
                      onClick={() => void prepare(item, key, "pdf")}
                    >
                      {sharing === `${key}:pdf` ? "Đang chuẩn bị PDF…" : "Tải báo cáo PDF"}
                    </button>
                    <a
                      className="button-link"
                      href={`${location.pathname}?reportClass=${item.classId}&reportStudent=${item.studentId}&reportMonth=${month}${classHref(item.classId, "reports")}`}
                    >
                      Xem báo cáo tháng
                    </a>
                    </Menu>
                    </div>
                  </div>
                  {shareNote[key] && <p role="status">{shareNote[key]}</p>}
                  {zaloFor[key] && (
                    <a
                      className="button-link primary"
                      href={zaloFor[key]}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Mở Zalo của phụ huynh
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
          {pages > 1 && (
            <div className="billing-pager" role="group" aria-label="Phân trang">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
                <ChevronLeft size={18} aria-hidden="true" /> Trước
              </button>
              <span>
                Trang {page}/{pages}
              </span>
              <button
                disabled={page >= pages}
                onClick={() => setPage(page + 1)}
              >
                Sau <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
          )}
        </>
      )}
      {bulkOpen && (
        <BulkReceipt
          month={month}
          items={[...picked.values()]}
          onClose={(paid) => {
            setBulkOpen(false);
            setPicked((current) => {
              const next = new Map(current);
              for (const key of paid) next.delete(key);
              return next;
            });
            void load();
          }}
        />
      )}
      {receiptFor && (
        <Popup
          open
          onOpenChange={(next) => {
            if (!next) setReceiptFor(null);
          }}
          title={`Nhận tiền học phí: ${receiptFor.name}`}
          description={`${receiptFor.className} · còn nợ ${money(receiptFor.totalDebtVnd)}`}
          locked={receiptLocked}
        >
          <ReceiptForm
            key={`${receiptFor.classId}/${receiptFor.studentId}`}
            classId={receiptFor.classId}
            studentId={receiptFor.studentId}
            studentName={receiptFor.name}
            month={month}
            onUndone={() => void load()}
            version={receiptFor.version}
            suggested={receiptFor.totalDebtVnd}
            canWrite={canWrite}
            canReplay={canWrite}
            onDenied={denied}
            onLockChange={setReceiptLocked}
            onSaved={() => {
              setReceiptFor(null);
              void load();
            }}
          />
        </Popup>
      )}
      {historyFor && (
        <PaymentSheet
          classId={historyFor.classId}
          studentId={historyFor.studentId}
          studentName={historyFor.name}
          context={historyFor.className}
          month={month}
          canWrite={canWrite}
          onClose={() => setHistoryFor(null)}
          onDenied={denied}
          onChanged={() => void load()}
        />
      )}
    </>
  );
}
