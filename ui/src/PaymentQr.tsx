import { useEffect, useRef, useState } from "react";
import {
  base64Bytes,
  centreSquare,
  cropToPngBase64,
  ImageRejected,
  needsCrop,
  QR_ACCEPT,
  readPicture,
  toPngBase64,
} from "./png-image";
import { QrCropper } from "./QrCropper";
import { api, ApiError } from "./api";
import { Popup } from "./ui/popup";
import { money } from "./tuition-api";
import { BankPicker } from "./BankPicker";
import { SampleQr } from "./SampleQr";
import {
  accountErrors,
  digitsOnly,
  findBank,
  normalizeAccountName,
} from "./banks";

import { ZaloReminder } from "./ZaloReminder";
import type { ReminderSummary } from "./zalo-reminder";
export type Recipient = {
  bankBin: string;
  bankName: string;
  accountNo: string;
  accountName: string;
  hasStaticQr: boolean;
  /** "vietqr": a code with the amount per request (the static image is a fallback). "static": always the uploaded image. */
  qrMode: "vietqr" | "static";
  version: number;
};
type Transfer = Recipient & {
  amountVnd: string;
  content: string;
  qrKind: "vietqr" | "static" | "manual";
  qrDataUrl: string | null;
  staticQrDataUrl: string | null;
  recipientVersion: number;
};
function message(e: unknown) {
  return e instanceof ApiError
    ? Object.values(e.errors ?? {})
        .flat()
        .join(" ") || e.message
    : "Không thể kết nối. Vui lòng thử lại.";
}

export function RecipientSettings({
  canWrite,
  onDenied,
  onChanged,
}: {
  canWrite: boolean;
  onDenied: (e: ApiError) => void;
  onChanged: (r: Recipient | null) => void;
}) {
  const [draft, setDraft] = useState({
    bankBin: "",
    bankName: "",
    accountNo: "",
    accountName: "",
    qrMode: "vietqr" as Recipient["qrMode"],
    version: 0,
  });
  const [saved, setSaved] = useState<Recipient | null>(null);
  // "Ngân hàng khác": a BIN the list does not know is typed and kept by hand.
  const [manual, setManual] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [hasQr, setHasQr] = useState(false);
  // The last picture chosen, kept so the teacher can crop it again; `required` when it is not usable as it is.
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const [cropping, setCropping] = useState<{ required: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  function apply(r: Recipient) {
    setDraft({ ...r, qrMode: r.qrMode ?? "vietqr" });
    setSaved(r);
    setHasQr(r.hasStaticQr);
    setImage(null);
    setErrors({});
    // A saved bank the list does not know stays as it is, shown in the manual fields, never blanked.
    setManual(!findBank(r.bankBin));
    onChanged(r);
  }
  async function load() {
    setBusy(true);
    setError("");
    try {
      apply(await api<Recipient>("/billing/recipient"));
      setLoaded(true);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        onChanged(null);
        setLoaded(true);
      } else {
        setError(message(e));
        if (e instanceof ApiError) onDenied(e);
      }
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const dirty =
    !saved ||
    saved.bankBin !== draft.bankBin ||
    saved.bankName !== draft.bankName ||
    saved.accountNo !== draft.accountNo ||
    saved.accountName !== draft.accountName.trim() ||
    (saved.qrMode ?? "vietqr") !== draft.qrMode ||
    image !== null;
  // What the server will hold after saving: a new picture, the kept one, or none ("" removes it).
  const willHaveQr = image ? true : image === "" ? false : hasQr;
  const locked = !canWrite || busy || !loaded;
  const fieldError = (key: string) =>
    errors[key] && (
      <small id={`recipient-${key}-error`} className="error">
        {errors[key]}
      </small>
    );
  return (
    <section aria-label="Tài khoản nhận tiền">
      <div className="card-heading">
        <h4>Tài khoản nhận tiền</h4>
        <button disabled={busy} onClick={() => void load()}>
          Tải lại tài khoản nhận tiền
        </button>
      </div>
      <p>
        Xem trước theo thông tin bạn nhập; chưa xác minh tên người nhận với ngân
        hàng.
      </p>
      <form
        className="roster-form"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          const found = accountErrors(draft);
          if (manual && !draft.bankName.trim())
            found.bankName = "Nhập tên ngân hàng.";
          if (draft.qrMode === "static" && !willHaveQr)
            found.staticQrBase64 =
              "Chế độ QR tĩnh cần ảnh QR ngân hàng. Tải ảnh QR lên hoặc chọn VietQR.";
          setErrors(found);
          if (Object.keys(found).length) return;
          setBusy(true);
          setError("");
          try {
            apply(
              await api<Recipient>("/billing/recipient", "POST", {
                ...draft,
                bankName: draft.bankName.trim(),
                accountName: draft.accountName.trim(),
                staticQrBase64: image,
                qrMode: draft.qrMode,
              }),
            );
          } catch (e) {
            setError(message(e));
            if (e instanceof ApiError) onDenied(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        {manual ? (
          <>
            <label>
              Mã BIN ngân hàng
              <input
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                aria-invalid={!!errors.bankBin || undefined}
                aria-describedby="recipient-bankBin-error"
                value={draft.bankBin}
                disabled={locked}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    bankBin: e.target.value.replace(/\D/g, "").slice(0, 6),
                  })
                }
              />
            </label>
            {fieldError("bankBin")}
            <label>
              Tên ngân hàng
              <input
                maxLength={100}
                aria-invalid={!!errors.bankName || undefined}
                aria-describedby="recipient-bankName-error"
                value={draft.bankName}
                disabled={locked}
                onChange={(e) =>
                  setDraft({ ...draft, bankName: e.target.value })
                }
              />
            </label>
            {fieldError("bankName")}
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                setManual(false);
                setDraft({ ...draft, bankBin: "", bankName: "" });
              }}
            >
              Chọn ngân hàng từ danh sách
            </button>
          </>
        ) : (
          <>
            <BankPicker
              bin={draft.bankBin}
              disabled={locked}
              invalid={!!errors.bankBin}
              describedBy="recipient-bankBin-error"
              onPick={(bank) => {
                setDraft((d) => ({
                  ...d,
                  bankBin: bank.bin,
                  bankName: bank.shortName,
                }));
                setErrors((current) => ({ ...current, bankBin: "" }));
              }}
              onClear={() =>
                setDraft((d) => ({ ...d, bankBin: "", bankName: "" }))
              }
              onOther={() => {
                setManual(true);
                setDraft((d) => ({ ...d, bankBin: "", bankName: "" }));
              }}
            />
            {fieldError("bankBin")}
          </>
        )}
        <label>
          Số tài khoản
          <input
            inputMode="numeric"
            autoComplete="off"
            maxLength={19}
            aria-invalid={!!errors.accountNo || undefined}
            aria-describedby="recipient-accountNo-error"
            value={draft.accountNo}
            disabled={locked}
            onChange={(e) =>
              setDraft({ ...draft, accountNo: digitsOnly(e.target.value) })
            }
          />
        </label>
        {fieldError("accountNo")}
        <label>
          Tên chủ tài khoản
          <input
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={50}
            aria-invalid={!!errors.accountName || undefined}
            aria-describedby="recipient-accountName-hint recipient-accountName-error"
            value={draft.accountName}
            disabled={locked}
            onChange={(e) =>
              setDraft({
                ...draft,
                accountName: normalizeAccountName(e.target.value),
              })
            }
          />
        </label>
        <small id="recipient-accountName-hint" className="hint">
          Tự chuyển thành chữ hoa không dấu, giống tên in trên tài khoản ngân
          hàng.
        </small>
        {fieldError("accountName")}
        <fieldset className="qr-mode" disabled={locked}>
          <legend>Cách thanh toán hiển thị cho phụ huynh</legend>
          <label>
            <input
              type="radio"
              name="qr-mode"
              value="vietqr"
              checked={draft.qrMode === "vietqr"}
              onChange={() => setDraft({ ...draft, qrMode: "vietqr" })}
            />
            VietQR: tạo mã kèm đúng số tiền và nội dung cho từng học sinh
          </label>
          <label>
            <input
              type="radio"
              name="qr-mode"
              value="static"
              checked={draft.qrMode === "static"}
              onChange={() => setDraft({ ...draft, qrMode: "static" })}
            />
            QR tĩnh: luôn dùng ảnh QR ngân hàng bạn tải lên (phụ huynh tự nhập số tiền)
          </label>
        </fieldset>
        <small className="hint">
          {draft.qrMode === "vietqr"
            ? "Nếu không tạo được VietQR, hệ thống dùng QR tĩnh (nếu có) hoặc chỉ hiện thông tin chuyển khoản."
            : "QR tĩnh không kèm số tiền; số tiền và nội dung chuyển khoản vẫn được ghi rõ bên cạnh mã."}
        </small>
        <label>
          QR ngân hàng tĩnh (PNG, JPG hoặc WebP; ảnh không vuông sẽ phải cắt)
          <input
            ref={fileInput}
            type="file"
            accept={QR_ACCEPT}
            disabled={!canWrite || busy}
            aria-invalid={!!errors.staticQrBase64 || undefined}
            aria-describedby="recipient-staticQrBase64-error"
            onChange={async (e) => {
              const input = e.target;
              const file = input.files?.[0];
              if (!file) return;
              setBusy(true);
              try {
                const bitmap = await readPicture(file);
                picture?.close();
                setPicture(bitmap);
                if (needsCrop(bitmap.width, bitmap.height)) {
                  setCropping({ required: true });
                  return;
                }
                // A square PNG is kept byte for byte; anything else is redrawn as PNG.
                let data = await toPngBase64(file);
                if (base64Bytes(data) > 1048576)
                  data = await cropToPngBase64(
                    bitmap,
                    centreSquare(bitmap.width, bitmap.height),
                  );
                setImage(data);
                setErrors((current) => ({ ...current, staticQrBase64: "" }));
                setError("");
              } catch (error) {
                setError(
                  error instanceof ImageRejected
                    ? error.message
                    : "Không thể đọc ảnh.",
                );
                input.value = "";
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
        {fieldError("staticQrBase64")}
        {picture && image && (
          <button
            type="button"
            disabled={!canWrite || busy}
            onClick={() => setCropping({ required: false })}
          >
            Cắt lại ảnh QR
          </button>
        )}
        {(hasQr || image) && (
          <p>
            Đã có QR tĩnh riêng tư. Khi đổi người nhận, hãy tải QR tương ứng.
          </p>
        )}
        {image && (
          <img
            className="payment-qr"
            src={`data:image/png;base64,${image}`}
            alt="Xem trước QR tĩnh"
          />
        )}
        <p>
          Xem trước người nhận: {draft.bankName} · {draft.accountNo} ·{" "}
          {draft.accountName.trim()}
        </p>
        <div className="form-actions">
          <button className="primary" disabled={locked}>
            Lưu tài khoản nhận tiền
          </button>
          <button
            type="button"
            disabled={!canWrite || busy}
            onClick={() => {
              setImage("");
              setHasQr(false);
            }}
          >
            Xóa QR tĩnh khi lưu
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {cropping && picture && (
        <QrCropper
          bitmap={picture}
          required={cropping.required}
          onDone={(png) => {
            setImage(png);
            setErrors((current) => ({ ...current, staticQrBase64: "" }));
            setError("");
            setCropping(null);
          }}
          onCancel={() => {
            // An uncropped picture that is not square cannot be used.
            if (cropping.required && fileInput.current) fileInput.current.value = "";
            setCropping(null);
          }}
        />
      )}
      <SampleQr
        disabled={!canWrite || busy || !saved || dirty}
        reason={
          !saved
            ? "Lưu tài khoản nhận tiền trước khi tạo QR mẫu."
            : dirty
              ? "Bạn đã sửa thông tin chưa lưu. Lưu trước để QR mẫu dùng đúng tài khoản."
              : undefined
        }
        onDenied={onDenied}
      />
    </section>
  );
}

export function PaymentQr({
  classId,
  className,
  studentId,
  studentName,
  month,
  version,
  recipient,
  enabled,
  reminder,
  onReminded,
  onDenied,
}: {
  classId: string;
  className: string;
  studentId: string;
  studentName: string;
  month: string;
  version: number;
  recipient: Recipient | null;
  enabled: boolean;
  /** Reminders already sent this month, shown in the popup. */
  reminder?: ReminderSummary;
  onReminded: () => void;
  onDenied: (e: ApiError) => void;
}) {
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [useStatic, setUseStatic] = useState(false);
  const generation = useRef(0);
  // The teacher chose the static QR: it is the code, not a fallback, so no error notice.
  const chosenStatic =
    transfer?.qrMode === "static" && transfer.qrKind === "static";
  // VietQR was wanted but is not usable: the notice explains it and carries the static QR when there is one.
  const fallback =
    !!transfer &&
    !chosenStatic &&
    (transfer.qrKind !== "vietqr" || imageFailed || useStatic);
  const fallbackQr =
    fallback && !imageFailed
      ? useStatic
        ? transfer!.staticQrDataUrl
        : transfer!.qrKind === "static"
          ? transfer!.qrDataUrl
          : null
      : null;
  useEffect(() => {
    generation.current++;
    setTransfer(null);
    setError("");
    setBusy(false);
  }, [classId, studentId, month, version, recipient?.version, enabled]);
  // Revalidate while a request is visible; never keep a known stale QR on screen.
  useEffect(() => {
    if (!transfer) return;
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const [r, p] = await Promise.all([
          api<Recipient>("/billing/recipient"),
          api<{ version: number; status: string }>(
            `/billing/classes/${classId}/payments?month=${month}`,
          ),
        ]);
        if (
          active &&
          (r.version !== transfer.recipientVersion ||
            p.version !== transfer.version ||
            p.status !== "ready")
        ) {
          generation.current++;
          setTransfer(null);
          setError(
            "Mã cũ lỗi thời. Tải lại công nợ và tài khoản rồi tạo mã mới.",
          );
        }
      } catch {
        if (active) {
          setTransfer(null);
          setError("Không xác minh được mã hiện tại. Vui lòng tải lại.");
        }
      }
    }, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [transfer, classId, month]);
  return (
    <section aria-label={`Yêu cầu chuyển khoản · ${studentName}`}>
      <button
        disabled={!enabled || busy}
        onClick={async () => {
          const current = ++generation.current;
          setBusy(true);
          setTransfer(null);
          setError("");
          setImageFailed(false);
          setUseStatic(false);
          try {
            const result = await api<Transfer>(
              `/billing/classes/${classId}/transfer-request`,
              "POST",
              {
                studentId,
                month,
                version,
                recipientVersion: recipient?.version ?? 0,
              },
            );
            if (current === generation.current) setTransfer(result);
          } catch (e) {
            if (current === generation.current) {
              setError(message(e));
              if (e instanceof ApiError) onDenied(e);
            }
          } finally {
            if (current === generation.current) setBusy(false);
          }
        }}
      >
        Tạo yêu cầu chuyển khoản
      </button>
      {enabled && !recipient && (
        <p className="notice">
          Chưa có tài khoản nhận tiền.{" "}
          <a href="#/setup/2">Thiết lập tài khoản nhận tiền</a> để tạo QR.
        </p>
      )}
      {(busy || error || transfer) && (
        <Popup
          open
          title="Yêu cầu chuyển khoản"
          onOpenChange={(next) => {
            if (next) return;
            // Closing drops the code: a QR must never stay on screen after it may have gone stale.
            generation.current++;
            setTransfer(null);
            setError("");
            setBusy(false);
          }}
        >
          <section aria-label="Mã chuyển khoản" className="grid gap-2">
            {busy && <p role="status">Đang tạo mã…</p>}
            {error && <p role="alert">{error}</p>}
            {transfer && (
              <>
                <p>
                  {chosenStatic && !imageFailed
                    ? "QR tĩnh của ngân hàng — phụ huynh tự nhập số tiền và nội dung"
                    : !fallback
                      ? "VietQR có số tiền và nội dung"
                      : fallbackQr
                        ? "QR tĩnh — tự nhập số tiền và nội dung"
                        : "Chuyển khoản thủ công — tự nhập đầy đủ thông tin"}
                </p>
                {fallback || (chosenStatic && imageFailed) ? (
                  <div role="alert" className="qr-fallback">
                    <p>
                      Không có VietQR dùng được. Kiểm tra người nhận, tự nhập
                      đúng số tiền và nội dung bên dưới.
                    </p>
                    {fallbackQr && (
                      <figure>
                        <img
                          className="payment-qr"
                          src={fallbackQr}
                          alt="QR ngân hàng tĩnh"
                          onError={() => setImageFailed(true)}
                        />
                        <figcaption>
                          Dùng tạm QR tĩnh của ngân hàng:{" "}
                          <strong>không kèm số tiền</strong>.
                        </figcaption>
                      </figure>
                    )}
                  </div>
                ) : null}
                <div className="vietqr-card">
                  <div className="vietqr-head">
                    <span className="vietqr-brand" aria-hidden="true">
                      <b className="viet">VIET</b>
                      <b className="qr">QR</b>
                    </span>
                    <small>Quét mã bằng ứng dụng ngân hàng</small>
                  </div>
                  {!fallback && transfer.qrDataUrl && !imageFailed && (
                    <img
                      className="payment-qr"
                      src={transfer.qrDataUrl}
                      alt={
                        chosenStatic
                          ? "QR ngân hàng tĩnh"
                          : "VietQR chuyển khoản"
                      }
                      onError={() => {
                        // A broken VietQR falls back to the static QR, shown in the notice above.
                        if (!chosenStatic && transfer.staticQrDataUrl)
                          setUseStatic(true);
                        else setImageFailed(true);
                      }}
                    />
                  )}
                  <div className="vietqr-amount">
                    <span>Số tiền chuyển:</span>{" "}
                    <strong>{money(transfer.amountVnd)}</strong>
                  </div>
                  <div className="vietqr-info">
                    <p>
                      <span>Ngân hàng:</span> {transfer.bankName} (
                      {transfer.bankBin})
                    </p>
                    <p>
                      <span>Tài khoản:</span> {transfer.accountNo}
                    </p>
                    <p>
                      <span>Người nhận:</span> {transfer.accountName}
                    </p>
                    <p>
                      <span>Nội dung:</span> {transfer.content}
                    </p>
                  </div>
                </div>
                <p>
                  Quét QR không xác nhận đã nhận tiền. Chỉ ghi nhận sau khi kiểm
                  tra tài khoản ngân hàng.
                </p>
                <ZaloReminder
                  classId={classId}
                  className={className}
                  studentId={studentId}
                  studentName={studentName}
                  month={month}
                  summary={reminder}
                  onReminded={onReminded}
                  onDenied={onDenied}
                  transfer={{
                    amountVnd: transfer.amountVnd,
                    content: transfer.content,
                    bankName: transfer.bankName,
                    accountNo: transfer.accountNo,
                    accountName: transfer.accountName,
                    // The image the popup shows is the one sent: VietQR with the amount, else the static QR.
                    qrDataUrl:
                      !fallback && !imageFailed
                        ? transfer.qrDataUrl
                        : (fallbackQr ?? null),
                    qrHasAmount: !fallback && !imageFailed && !chosenStatic,
                  }}
                />
              </>
            )}
          </section>
        </Popup>
      )}
    </section>
  );
}
