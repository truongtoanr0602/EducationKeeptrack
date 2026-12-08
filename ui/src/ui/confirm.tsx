import { useSyncExternalStore } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { cn } from "./cn";

// The in-app confirmation (design-system MASTER §6): names the object and the consequence, never window.confirm.
// Call `confirmAction(...)` anywhere; one <ConfirmHost /> (mounted in main.tsx) shows it.

export type ConfirmOptions = {
  title: string;
  /** What will happen, in one or two sentences. */
  description?: string;
  /** The action's own verb, e.g. "Đóng bài". Never just "OK". */
  confirmLabel: string;
  cancelLabel?: string;
  /** Red confirm button for actions that delete or cannot be undone. */
  destructive?: boolean;
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

let current: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  // A second request while one is open answers the first with "no".
  current?.resolve(false);
  return new Promise((resolve) => {
    current = { ...options, resolve };
    emit();
  });
}

function answer(ok: boolean) {
  const pending = current;
  current = null;
  emit();
  pending?.resolve(ok);
}

export function ConfirmHost() {
  const pending = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
  return (
    <Dialog.Root open={!!pending} onOpenChange={(open) => !open && answer(false)}>
      <Dialog.Portal>
        <Dialog.Overlay className="popup-overlay fixed inset-0 z-[70] bg-slate-900/45" />
        <Dialog.Content
          role="alertdialog"
          {...(pending?.description ? {} : { "aria-describedby": undefined })}
          className="popup-center fixed top-1/2 left-1/2 z-[71] w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-6 shadow-2xl outline-none"
        >
          <Dialog.Title className="text-lg leading-snug font-semibold text-slate-900">
            {pending?.title}
          </Dialog.Title>
          {pending?.description && (
            <Dialog.Description className="mt-2 text-[0.9375rem] text-slate-600">
              {pending.description}
            </Dialog.Description>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            {/* For a destructive action the safe choice has the focus. */}
            <Dialog.Close asChild>
              <button type="button" className="min-w-24" autoFocus={!!pending?.destructive}>
                {pending?.cancelLabel ?? "Huỷ"}
              </button>
            </Dialog.Close>
            <button
              type="button"
              autoFocus={!pending?.destructive}
              className={cn("primary min-w-24", pending?.destructive && "danger")}
              onClick={() => answer(true)}
            >
              {pending?.confirmLabel}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
