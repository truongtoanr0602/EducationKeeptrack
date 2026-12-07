/** Image types a QR upload accepts. The server stores and shows PNG only, so anything else is converted first. */
export const QR_ACCEPT = "image/png,image/jpeg,image/webp";
const CONVERTIBLE = new Set(["image/jpeg", "image/webp"]);
/** A phone photo can be large; the picture is only read here, never stored as it came. */
export const MAX_SOURCE_BYTES = 10 * 1024 * 1024;

const readBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

export class ImageRejected extends Error {}

/**
 * Base64 of a PNG for `file`. A PNG is passed through byte for byte. A JPEG or WebP is drawn on a white canvas
 * (neither has transparency to keep), shrunk to `maxSide` pixels on its longer side and saved as PNG: a QR code is flat
 * black and white, so PNG keeps its edges sharp. Throws ImageRejected for any other type or an unreadable image.
 */
export async function toPngBase64(file: File, maxSide = 1024) {
  if (file.type === "image/png") return readBase64(file);
  if (!CONVERTIBLE.has(file.type) || file.size > MAX_SOURCE_BYTES)
    throw new ImageRejected("Chọn ảnh PNG, JPG hoặc WebP.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageRejected("Không đọc được ảnh này.");
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new ImageRejected("Không đọc được ảnh này.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const png = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!png) throw new ImageRejected("Không đọc được ảnh này.");
  return readBase64(png);
}

/** Decoded size of a base64 string, to check the limit after a conversion. */
export const base64Bytes = (data: string) =>
  Math.floor((data.length * 3) / 4) -
  (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);

/** Size of the area kept from a picture, in the picture's own pixels. */
export type CropArea = { x: number; y: number; size: number };

/**
 * A QR must be roughly square to scan well and to fit the payment card and the PDF. A bank screenshot or a photo of a
 * printed card usually is not, so such a picture has to be cropped to the code first.
 */
export const needsCrop = (width: number, height: number) => {
  const ratio = width / height;
  return ratio < 0.9 || ratio > 1.1;
};

/** Decodes a picture for cropping. Throws ImageRejected for a type the QR upload does not take or an unreadable file. */
export async function readPicture(file: File) {
  if (!QR_ACCEPT.split(",").includes(file.type) || file.size > MAX_SOURCE_BYTES)
    throw new ImageRejected("Chọn ảnh PNG, JPG hoặc WebP.");
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageRejected("Không đọc được ảnh này.");
  }
}

/** The largest square in the middle of the picture: where the cropper starts. */
export const centreSquare = (width: number, height: number): CropArea => {
  const size = Math.min(width, height);
  return {
    x: Math.round((width - size) / 2),
    y: Math.round((height - size) / 2),
    size,
  };
};

/** Base64 PNG of `area` of `bitmap` on white, at most `maxSide` pixels wide. */
export async function cropToPngBase64(
  bitmap: ImageBitmap,
  area: CropArea,
  maxSide = 1024,
) {
  const side = Math.max(1, Math.round(Math.min(area.size, maxSide)));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const context = canvas.getContext("2d");
  if (!context) throw new ImageRejected("Không đọc được ảnh này.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, side, side);
  // Keep the code's edges hard: smoothing blurs the modules when the picture is shrunk.
  context.imageSmoothingEnabled = side < area.size;
  context.drawImage(bitmap, area.x, area.y, area.size, area.size, 0, 0, side, side);
  const png = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!png) throw new ImageRejected("Không đọc được ảnh này.");
  return readBase64(png);
}
