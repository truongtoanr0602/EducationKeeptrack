import { Component, type ErrorInfo, type ReactNode } from "react";

// Without a boundary, one render error or one lazy-loaded screen that fails to download unmounts the whole app
// and leaves a blank page with no way out. This keeps a message and a reload button instead.
type State = { error: Error | null };

const chunkFailure = (error: Error) =>
  /dynamically imported module|Importing a module script failed|error loading dynamically|Failed to fetch/i.test(
    error.message,
  );

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Screen failed to render", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="crash-screen">
        <h1>Không mở được màn hình này</h1>
        <p role="alert">
          {chunkFailure(error)
            ? "Không tải được một phần của trang, thường do mạng chập chờn hoặc ứng dụng vừa được cập nhật."
            : "Đã có lỗi khi hiển thị trang."}{" "}
          Dữ liệu đã lưu không bị ảnh hưởng; phần đang nhập dở chưa lưu có thể
          mất khi tải lại.
        </p>
        <button className="primary" onClick={() => window.location.reload()}>
          Tải lại trang
        </button>
      </main>
    );
  }
}
