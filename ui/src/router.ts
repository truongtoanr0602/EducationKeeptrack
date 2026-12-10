import { useEffect, useState } from "react";

// Screens are addressed by the URL fragment (#/classes/<id>/<section>[/<tab>]) so the app keeps
// working behind the same-origin API without server-side routes. Per-screen state (month, selected
// assessment, report scope…) stays in the query string, as before.
export type Section = "students" | "sessions" | "learning";
// "learning" (Học tập) holds three areas (ADR 0009, 09/12/2026): what is taught, how it is tested, how each student
// progresses. Every tab belongs to exactly one area; the AI tabs (materials, plans) are hidden without AI access.
export type LearningArea = "content" | "tests" | "progress";
export type ClassTab =
  | "curriculum"
  | "lessons"
  | "materials"
  | "exams"
  | "questions"
  | "assessments"
  | "competency"
  | "plans";
export type Route =
  // Cross-class top-level screens (ADR 0005, 0009): today's sessions, tuition, monthly reports. Học phí and Báo cáo
  // also hold one class's fee screen and report screen.
  | { name: "today" }
  | { name: "billing"; classId?: string }
  | { name: "reports"; classId?: string }
  // Thống kê (round 4, Q5): every class, or one (#/stats/classes/<id>).
  | { name: "stats"; classId?: string }
  | { name: "student"; studentId: string }
  | { name: "classes" }
  | {
      name: "class";
      classId: string;
      section: Section;
      /** Only for section "learning": which area. */
      area?: LearningArea;
      tab?: ClassTab;
    }
  // Teacher: service status, payment reconciliation, AI quota, login email.
  | { name: "account" }
  // First-run setup (UX8-5): 1 = class, 2 = receiving account, 3 = students.
  | { name: "setup"; step: 1 | 2 | 3 }
  // Admin: service access only (never classes, students or tuition).
  | { name: "admin-teachers"; teacherId?: string }
  | { name: "admin-settings" };

// Lịch first: a class opens on its sessions, the daily task (design decisions 2026-12-09, round 3, Q20).
export const sections: { id: Section; label: string; icon: string }[] = [
  { id: "sessions", label: "Lịch", icon: "▦" },
  { id: "students", label: "Học sinh", icon: "◎" },
  { id: "learning", label: "Học tập", icon: "☷" },
];
export const learningAreas: { id: LearningArea; label: string }[] = [
  { id: "content", label: "Nội dung" },
  { id: "tests", label: "Kiểm tra" },
  { id: "progress", label: "Tiến bộ" },
];
/** Every Học tập tab, in display order, with its area. `ai` tabs are hidden without AI access (ADR 0003, 0005). */
export const learningTabs: {
  id: ClassTab;
  label: string;
  area: LearningArea;
  ai?: boolean;
}[] = [
  { id: "curriculum", label: "Chương trình lớp", area: "content" },
  { id: "lessons", label: "Buổi chương trình", area: "content" },
  { id: "materials", label: "Học liệu", area: "content", ai: true },
  { id: "exams", label: "Đề kiểm tra", area: "tests" },
  { id: "questions", label: "Ngân hàng câu hỏi", area: "tests" },
  { id: "assessments", label: "Đánh giá", area: "progress" },
  { id: "competency", label: "Hồ sơ năng lực", area: "progress" },
  { id: "plans", label: "Kế hoạch ôn tập", area: "progress", ai: true },
];
export const areaOf = (tab: ClassTab): LearningArea =>
  learningTabs.find((x) => x.id === tab)!.area;
/** The tabs of an area a user may see; the first one is the area's default. */
export const tabsOf = (area: LearningArea, ai: boolean) =>
  learningTabs.filter((x) => x.area === area && (ai || !x.ai));

const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isTab = (id?: string): id is ClassTab =>
  learningTabs.some((x) => x.id === id);
const isArea = (id?: string): id is LearningArea =>
  learningAreas.some((x) => x.id === id);

export function parse(hash: string): Route {
  const raw = hash.replace(/^#/, "");
  // Links from before screen navigation used "#<classId>".
  if (guid.test(raw))
    return { name: "class", classId: raw, section: "sessions" };
  const [first, classId, section, tab, inner] = raw
    .replace(/^\//, "")
    .split("/");
  if (first === "account") return { name: "account" };
  if (first === "setup")
    return {
      name: "setup",
      step: classId === "3" ? 3 : classId === "2" ? 2 : 1,
    };
  if (first === "students" && classId && guid.test(classId))
    return { name: "student", studentId: classId };
  // #/billing/classes/<id> and #/reports/classes/<id>: one class's fee or report screen.
  if (first === "billing" || first === "reports" || first === "stats")
    return classId === "classes" && section && guid.test(section)
      ? { name: first, classId: section }
      : { name: first };
  if (first === "admin" && classId === "settings")
    return { name: "admin-settings" };
  if (first === "admin")
    return section && guid.test(section)
      ? { name: "admin-teachers", teacherId: section }
      : { name: "admin-teachers" };
  if (first === "classes" && !classId) return { name: "classes" };
  if (first !== "classes" || !classId || !guid.test(classId))
    return { name: "today" };
  // The fee and report screens of a class moved to Học phí and Báo cáo (ADR 0009).
  if (section === "tuition") return { name: "billing", classId };
  if (section === "reports") return { name: "reports", classId };
  const learning = (area: LearningArea, tabId?: ClassTab): Route => ({
    name: "class",
    classId,
    section: "learning",
    area: tabId ? areaOf(tabId) : area,
    tab: tabId,
  });
  // Earlier Học tập links, oldest first: #/classes/<id>/assessments, /program/<tab>, /personalization/<tab>, then
  // #/classes/<id>/learning/<assessments|program|personalization>/<tab>. Each opens the same screen in its new area.
  const legacy = (area?: string, tabId?: string): Route | null => {
    if (area === "assessments") return learning("progress", "assessments");
    if (area === "program")
      return learning("tests", isTab(tabId) ? tabId : undefined);
    if (area === "personalization")
      return learning("content", isTab(tabId) ? tabId : "materials");
    return null;
  };
  const old = legacy(section, tab);
  if (old) return old;
  if (section === "learning") {
    if (isArea(tab)) return learning(tab, isTab(inner) ? inner : undefined);
    return legacy(tab, inner) ?? learning("content");
  }
  const known = sections.find((x) => x.id === section)?.id ?? "sessions";
  return { name: "class", classId, section: known };
}

export function href(route: Route): string {
  if (route.name === "student") return `#/students/${route.studentId}`;
  if (route.name === "today") return "#/today";
  if (route.name === "billing" || route.name === "reports" || route.name === "stats")
    return route.classId
      ? `#/${route.name}/classes/${route.classId}`
      : `#/${route.name}`;
  if (route.name === "classes") return "#/classes";
  if (route.name === "account") return "#/account";
  if (route.name === "setup") return `#/setup/${route.step}`;
  if (route.name === "admin-settings") return "#/admin/settings";
  if (route.name === "admin-teachers")
    return route.teacherId
      ? `#/admin/teachers/${route.teacherId}`
      : "#/admin/teachers";
  if (route.section === "learning")
    return `#/classes/${route.classId}/learning/${route.area ?? "content"}${route.tab ? `/${route.tab}` : ""}`;
  return `#/classes/${route.classId}/${route.section}`;
}

/** A class screen; "tuition" and "reports" are that class's screens under Học phí and Báo cáo. */
export function classHref(
  classId: string,
  section: "students" | "sessions" | "tuition" | "reports",
) {
  if (section === "tuition") return href({ name: "billing", classId });
  if (section === "reports") return href({ name: "reports", classId });
  return href({ name: "class", classId, section });
}

/** A Học tập tab, or an area (its first visible tab is chosen on the screen). */
export function learningHref(classId: string, to: ClassTab | LearningArea) {
  return isArea(to)
    ? href({ name: "class", classId, section: "learning", area: to })
    : href({
        name: "class",
        classId,
        section: "learning",
        area: areaOf(to),
        tab: to,
      });
}

export function navigate(route: Route) {
  window.location.hash = href(route);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(window.location.hash));
  useEffect(() => {
    const change = () => {
      const next = parse(window.location.hash);
      // An old link followed inside the app (or typed) shows the new address too.
      if (window.location.hash !== href(next)) {
        const url = new URL(window.location.href);
        url.hash = href(next);
        window.history.replaceState(null, "", url);
      }
      setRoute(next);
    };
    window.addEventListener("hashchange", change);
    // Normalize legacy or empty fragments without adding a history entry.
    const current = parse(window.location.hash);
    if (window.location.hash !== href(current)) {
      const url = new URL(window.location.href);
      url.hash = href(current);
      window.history.replaceState(null, "", url);
    }
    return () => window.removeEventListener("hashchange", change);
  }, []);
  return route;
}
