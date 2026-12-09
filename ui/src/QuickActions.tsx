import { useEffect, useState } from "react";
import {
  CalendarCheck,
  CalendarPlus,
  ChevronLeft,
  GraduationCap,
  UserPlus,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { TeacherClass } from "./api";
import { classHref, href } from "./router";
import { Popup } from "./ui/popup";

// The "+" button (design-system MASTER §7): the jobs a teacher starts most often, one tap from any screen. Jobs
// that belong to one class ask which class first, unless there is only one.

type ClassJob = "session" | "student";

export function QuickActions({
  open,
  onOpenChange,
  classes,
  onCreateClass,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  classes: TeacherClass[];
  onCreateClass: () => void;
}) {
  const [pick, setPick] = useState<ClassJob | null>(null);
  useEffect(() => {
    if (!open) setPick(null);
  }, [open]);
  const go = (target: string) => {
    onOpenChange(false);
    window.location.hash = target;
  };
  const forClass = (job: ClassJob, classId: string) =>
    go(classHref(classId, job === "session" ? "sessions" : "students"));
  const startClassJob = (job: ClassJob) => {
    if (classes.length === 1) forClass(job, classes[0].id);
    else setPick(job);
  };
  const actions: {
    icon: LucideIcon;
    label: string;
    hint: string;
    run: () => void;
    needsClass?: boolean;
  }[] = [
    {
      icon: Wallet,
      label: "Ghi nhận tiền học phí",
      hint: "Chọn học sinh trong danh sách còn nợ",
      run: () => go(href({ name: "billing" })),
      needsClass: true,
    },
    {
      icon: CalendarCheck,
      label: "Điểm danh hôm nay",
      hint: "Các buổi học hôm nay của mọi lớp",
      run: () => go(href({ name: "today" })),
      needsClass: true,
    },
    {
      icon: CalendarPlus,
      label: "Thêm buổi học",
      hint: "Buổi bù, buổi tăng cường",
      run: () => startClassJob("session"),
      needsClass: true,
    },
    {
      icon: UserPlus,
      label: "Thêm học sinh",
      hint: "Một em hoặc dán cả danh sách",
      run: () => startClassJob("student"),
      needsClass: true,
    },
    {
      icon: GraduationCap,
      label: "Tạo lớp mới",
      hint: "Tên lớp, lịch học và học phí",
      run: onCreateClass,
    },
  ];
  return (
    <Popup
      open={open}
      onOpenChange={onOpenChange}
      title={
        pick
          ? pick === "session"
            ? "Thêm buổi học cho lớp nào?"
            : "Thêm học sinh vào lớp nào?"
          : "Tạo nhanh"
      }
    >
      {pick ? (
        <div className="quick-list">
          <button type="button" className="quick-back" onClick={() => setPick(null)}>
            <ChevronLeft size={18} aria-hidden="true" /> Quay lại
          </button>
          <ul aria-label="Chọn lớp">
            {classes.map((item) => (
              <li key={item.id}>
                <button type="button" className="quick-item" onClick={() => forClass(pick, item.id)}>
                  <span className="quick-text">
                    <b>{item.name}</b>
                    <small>{item.subject}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ul className="quick-list" aria-label="Thao tác nhanh">
          {actions
            .filter((a) => !a.needsClass || classes.length > 0)
            .map(({ icon: Icon, label, hint, run }) => (
              <li key={label}>
                <button type="button" className="quick-item" onClick={run}>
                  <span className="quick-icon" aria-hidden="true">
                    <Icon size={22} />
                  </span>
                  <span className="quick-text">
                    <b>{label}</b>
                    <small>{hint}</small>
                  </span>
                </button>
              </li>
            ))}
        </ul>
      )}
    </Popup>
  );
}
