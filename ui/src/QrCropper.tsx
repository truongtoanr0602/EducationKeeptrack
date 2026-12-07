import { useEffect, useMemo, useRef, useState } from "react";
import { Popup } from "./ui/popup";
import {
  centreSquare,
  cropToPngBase64,
  ImageRejected,
  type CropArea,
} from "./png-image";

/**
 * Crops a picture to a square around the QR code. The square is dragged with a finger or the mouse, moved with the
 * arrow keys, and resized with the slider. Everything is measured in the picture's own pixels; the preview is scaled.
 */
export function QrCropper({
  bitmap,
  required,
  onDone,
  onCancel,
}: {
  bitmap: ImageBitmap;
  /** The picture cannot be used as it is (not square), so cancelling drops it. */
  required: boolean;
  onDone: (png: string) => void;
  onCancel: () => void;
}) {
  const { width, height } = bitmap;
  const [area, setArea] = useState<CropArea>(() => centreSquare(width, height));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; start: CropArea } | null>(null);
  const minSize = Math.max(40, Math.round(Math.min(width, height) * 0.15));
  const maxSize = Math.min(width, height);
  // The preview fits a 320px box; `scale` turns screen pixels into picture pixels.
  const scale = useMemo(() => Math.max(width, height) / 320, [width, height]);

  useEffect(() => {
    const c = canvas.current?.getContext("2d");
    if (!c || !canvas.current) return;
    canvas.current.width = Math.round(width / scale);
    canvas.current.height = Math.round(height / scale);
    c.drawImage(bitmap, 0, 0, canvas.current.width, canvas.current.height);
  }, [bitmap, width, height, scale]);

  const clamp = (next: CropArea): CropArea => {
    const size = Math.min(maxSize, Math.max(minSize, Math.round(next.size)));
    return {
      size,
      x: Math.min(width - size, Math.max(0, Math.round(next.x))),
      y: Math.min(height - size, Math.max(0, Math.round(next.y))),
    };
  };
  const resize = (size: number) =>
    setArea((a) => {
      // Grow or shrink around the centre of the current square.
      const centreX = a.x + a.size / 2;
      const centreY = a.y + a.size / 2;
      return clamp({ x: centreX - size / 2, y: centreY - size / 2, size });
    });

  async function finish() {
    setBusy(true);
    setError("");
    try {
      onDone(await cropToPngBase64(bitmap, area));
    } catch (e) {
      setError(e instanceof ImageRejected ? e.message : "Không thể cắt ảnh này.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Popup
      open
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
      title="Cắt ảnh QR"
      description={
        required
          ? "Ảnh chưa vuông nên chưa dùng được làm QR. Kéo khung vuông cho vừa mã QR rồi bấm Dùng ảnh đã cắt."
          : "Kéo khung vuông cho vừa mã QR, chừa một viền trắng nhỏ quanh mã."
      }
      locked={busy}
      footer={
        <div className="form-actions">
          <button type="button" className="primary" disabled={busy} onClick={() => void finish()}>
            Dùng ảnh đã cắt
          </button>
          <button type="button" disabled={busy} onClick={onCancel}>
            Hủy
          </button>
        </div>
      }
    >
      <div className="qr-cropper">
        <div className="qr-cropper-stage">
          <canvas ref={canvas} aria-hidden="true" />
          <div
            className="qr-cropper-frame"
            role="slider"
            tabIndex={0}
            aria-label="Vị trí khung cắt"
            aria-valuetext={`Cách trái ${area.x} điểm ảnh, cách trên ${area.y} điểm ảnh`}
            style={{
              left: area.x / scale,
              top: area.y / scale,
              width: area.size / scale,
              height: area.size / scale,
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, start: area };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) return;
              setArea(
                clamp({
                  ...d.start,
                  x: d.start.x + (e.clientX - d.x) * scale,
                  y: d.start.y + (e.clientY - d.y) * scale,
                }),
              );
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(e) => {
              const step = (e.shiftKey ? 10 : 2) * scale;
              const move: Record<string, [number, number]> = {
                ArrowLeft: [-step, 0],
                ArrowRight: [step, 0],
                ArrowUp: [0, -step],
                ArrowDown: [0, step],
              };
              const m = move[e.key];
              if (!m) return;
              e.preventDefault();
              setArea((a) => clamp({ ...a, x: a.x + m[0], y: a.y + m[1] }));
            }}
          />
        </div>
        <label className="field">
          Cỡ khung
          <input
            type="range"
            min={minSize}
            max={maxSize}
            value={area.size}
            disabled={busy}
            onChange={(e) => resize(Number(e.target.value))}
          />
        </label>
        <small className="hint">
          Ảnh gốc {width}×{height} · vùng giữ lại {area.size}×{area.size}
        </small>
        {error && <p role="alert">{error}</p>}
      </div>
    </Popup>
  );
}
