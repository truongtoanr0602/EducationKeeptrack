import { toast } from "sonner";

// One way to tell the teacher what happened (design-system MASTER §6). Copy pattern: past-tense verb + object +
// amount or name, e.g. "Đã ghi 500.000 đ cho Châu".

const plain = 4000;
// Long enough to read the toast and reach the button with a thumb.
const withUndo = 10000;

export type UndoOptions = {
  /** Runs when the teacher presses Hoàn tác. Its own success or failure is announced here. */
  undo: () => Promise<unknown> | unknown;
  /** Toast after a successful undo, e.g. "Đã huỷ khoản 500.000 đ của Châu". */
  undone: string;
  undoLabel?: string;
};

export const notify = {
  success(message: string, options?: { description?: string } & Partial<UndoOptions>) {
    const undo = options?.undo;
    return toast.success(message, {
      description: options?.description,
      duration: undo ? withUndo : plain,
      action: undo
        ? {
            label: options?.undoLabel ?? "Hoàn tác",
            onClick: () => {
              void Promise.resolve()
                .then(() => undo())
                .then(
                  () => notify.success(options?.undone ?? "Đã hoàn tác."),
                  (e: unknown) =>
                    notify.error("Chưa hoàn tác được.", {
                      description: e instanceof Error ? e.message : undefined,
                    }),
                );
            },
          }
        : undefined,
    });
  },
  error(message: string, options?: { description?: string }) {
    return toast.error(message, { description: options?.description, duration: 6000 });
  },
  info(message: string, options?: { description?: string }) {
    return toast(message, { description: options?.description, duration: plain });
  },
};
