import { clearCache } from "./cache";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors?: Record<string, string[]>,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

// The antiforgery token is reused across writes: one round trip instead of two per write. It is tied
// to the signed-in user, so it is dropped on any /auth write (login, logout, password change…) and
// whenever the server says the form session expired.
let csrfToken: Promise<string> | null = null;
export function resetCsrf() {
  csrfToken = null;
}
function fetchCsrf(): Promise<string> {
  csrfToken ??= fetch("/api/auth/csrf", {
    credentials: "same-origin",
    cache: "no-store",
  })
    .then(async (response) => {
      if (!response.ok)
        throw new ApiError(
          response.status,
          "Không thể mở phiên biểu mẫu. Vui lòng thử lại.",
        );
      return ((await response.json()) as { token: string }).token;
    })
    .catch((e) => {
      csrfToken = null;
      throw e;
    });
  return csrfToken;
}
const csrfExpired = "Phiên biểu mẫu đã hết hạn. Vui lòng thử lại.";

type ErrorBody = {
  message?: string;
  detail?: string;
  title?: string;
  errors?: Record<string, string[]>;
} & Record<string, unknown>;

// What the teacher reads when a request fails (design-system MASTER §6). The server's own Vietnamese text wins:
// `message`, then a ProblemDetails `detail`, then the field messages of a ValidationProblem joined together, then
// a `title` the server wrote in Vietnamese (ASP.NET's default titles are English and are skipped). Only when the
// server says nothing is a sentence chosen from the status code.
export function errorText(status: number, body: ErrorBody, fallback?: string): string {
  const text = (value: unknown) =>
    typeof value === "string" && value.trim() ? value.trim() : undefined;
  const fields = body.errors
    ? [...new Set(Object.values(body.errors).flat().filter(Boolean))].join(" ")
    : "";
  const title = text(body.title);
  return (
    text(body.message) ??
    text(body.detail) ??
    (text(fields) ||
      (title && /[^\u0000-\u007f]/.test(title) ? title : undefined) ||
      fallback ||
      statusText(status))
  );
}

function statusText(status: number): string {
  if (status === 401) return "Phiên đã hết hạn. Vui lòng đăng nhập lại.";
  if (status === 403) return "Tài khoản của bạn không có quyền thực hiện thao tác này.";
  if (status === 404) return "Không tìm thấy dữ liệu. Có thể dữ liệu đã bị xoá; hãy tải lại trang.";
  if (status === 409) return "Dữ liệu vừa được thay đổi ở nơi khác. Hãy tải lại rồi thử lại.";
  if (status === 413) return "Tệp quá lớn. Hãy chọn tệp nhỏ hơn.";
  if (status === 429) return "Bạn thao tác quá nhanh. Đợi một chút rồi thử lại.";
  if (status >= 500) return "Máy chủ đang gặp sự cố. Dữ liệu chưa được lưu; vui lòng thử lại sau ít phút.";
  return "Không thể hoàn tất yêu cầu. Vui lòng thử lại.";
}

async function send(
  path: string,
  method: string,
  body: unknown,
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (method !== "GET") {
    headers["X-CSRF-TOKEN"] = await fetchCsrf();
    headers["Content-Type"] = "application/json";
  }
  return fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
    cache: "no-store",
  });
}

export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  let response = await send(path, method, body);
  if (response.status === 400 && method !== "GET") {
    // A stale token is rejected before the request runs, so one retry with a fresh token cannot repeat a write.
    const rejected = await response
      .clone()
      .json()
      .catch(() => ({}) as { message?: string });
    if ((rejected as { message?: string }).message === csrfExpired) {
      resetCsrf();
      response = await send(path, method, body);
    }
  }
  if (method !== "GET") {
    if (path.startsWith("/auth/")) resetCsrf();
    // Any write may change what cached reads show, so cached reads are dropped.
    if (response.ok) clearCache();
  }
  if (!response.ok) {
    const error = (await response.json().catch(() => ({}))) as ErrorBody;
    throw new ApiError(response.status, errorText(response.status, error), error.errors, error);
  }
  return response.status === 204
    ? (undefined as T)
    : (response.json() as Promise<T>);
}

// Multipart upload of one file (Excel import, question images); same CSRF token and error shape as api().
export async function upload<T>(path: string, file: Blob, fileName: string): Promise<T> {
  const post = async () => {
    const form = new FormData();
    form.append("file", file, fileName);
    return fetch(`/api${path}`, {
      method: "POST",
      headers: { "X-CSRF-TOKEN": await fetchCsrf() },
      body: form,
      credentials: "same-origin",
      cache: "no-store",
    });
  };
  let response = await post();
  if (response.status === 400) {
    const rejected = (await response.clone().json().catch(() => ({}))) as { message?: string };
    if (rejected.message === csrfExpired) {
      resetCsrf();
      response = await post();
    }
  }
  if (response.ok) clearCache();
  if (!response.ok) {
    const error = (await response.json().catch(() => ({}))) as ErrorBody;
    throw new ApiError(
      response.status,
      errorText(response.status, error, response.status < 500 ? "Không thể tải tệp lên. Vui lòng thử lại." : undefined),
      error.errors,
      error,
    );
  }
  return (await response.json()) as T;
}

export type Access = {
  canRead: boolean;
  canWrite: boolean;
  canUseAi: boolean;
  status:
    "blocked" | "unverified" | "pending" | "rejected" | "active" | "expired";
};
export type Me = { email: string; role: "Teacher" | "Admin"; access: Access };
export type TeacherClass = {
  id: string;
  name: string;
  subject: string;
  description: string | null;
};
export type ClassDraft = { name: string; subject: string; description: string };
export const limits = { name: 120, subject: 80, description: 500 };
