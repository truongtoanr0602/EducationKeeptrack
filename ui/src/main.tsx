import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import { trackChromeSize } from "./chrome-size";
import { Toaster } from "sonner";
import { Loading } from "./ui/loading";
import { ErrorBoundary } from "./ui/error-boundary";
import { ConfirmHost } from "./ui/confirm";

// Students open an exam by link (#/lam-bai/<token>) without an account (ADR 0006): that page never loads the
// teacher shell or asks who is signed in.
const ExamTake = lazy(() =>
  import("./ExamTake").then((m) => ({ default: m.ExamTake })),
);
const examToken = /^#\/lam-bai\/([0-9a-f]{32})\/?$/i.exec(
  window.location.hash,
)?.[1];
window.addEventListener("hashchange", () => {
  const next = /^#\/lam-bai\/([0-9a-f]{32})\/?$/i.exec(
    window.location.hash,
  )?.[1];
  if (next !== examToken) window.location.reload();
});
trackChromeSize();
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Toaster
      position="top-center"
      closeButton
      duration={4000}
      offset={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
      mobileOffset={{ top: "calc(env(safe-area-inset-top) + 8px)" }}
      toastOptions={{ className: "ekt-toast" }}
    />
    <ConfirmHost />
    <ErrorBoundary>
      {examToken ? (
        <Suspense fallback={<Loading />}>
          <ExamTake token={examToken} />
        </Suspense>
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </React.StrictMode>,
);
