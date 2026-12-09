import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "./api";
import { learningPath, type CompetencyProfile, type SkillCompetency } from "./personalization-api";

export type ReportFacts = {
  held: number;
  present: number;
  absent: number;
  excused: number;
  assessments: { id: string; date: string; title: string; status: string; completion: number | null; correctness: number | null }[];
};

// What the month says about this student, read once per report (round 3, Q14 and Q15).
export function useReportFacts(path: string) {
  const [facts, setFacts] = useState<ReportFacts | null>(null);
  const [skills, setSkills] = useState<SkillCompetency[]>([]);
  useEffect(() => {
    let live = true;
    const [, , , classId, , studentId] = path.split("/");
    api<ReportFacts>(path + "/facts").then((f) => live && setFacts(f), () => live && setFacts(null));
    // Competency is optional: a class without a curriculum simply has no skill chips.
    api<CompetencyProfile>(`${learningPath(classId)}/competency`).then(
      (p) => live && setSkills(p.students.find((s) => s.studentId === studentId)?.skills ?? []),
      () => live && setSkills([]),
    );
    return () => {
      live = false;
    };
  }, [path]);
  return { facts, skills };
}

type Chip = { key: string; label: string; text: string };

export function commentChips(facts: ReportFacts | null, skills: SkillCompetency[]): Chip[] {
  const chips: Chip[] = [];
  if (facts && facts.held > 0) {
    const absent = facts.absent
      ? `, vắng ${facts.absent} buổi${facts.excused ? ` (${facts.excused} buổi có phép)` : ""}`
      : ", không vắng buổi nào";
    chips.push({
      key: "attendance",
      label: `Chuyên cần ${facts.present}/${facts.held} buổi`,
      text: `Trong tháng, em đi học ${facts.present}/${facts.held} buổi${absent}.`,
    });
  }
  for (const a of (facts?.assessments ?? []).slice(-3)) {
    if (a.completion == null) continue;
    const right = a.correctness == null ? "" : `, làm đúng ${a.correctness}%`;
    chips.push({
      key: `exam-${a.id}`,
      label: `${a.title}: ${a.correctness ?? a.completion}%`,
      text: `Bài "${a.title}": em hoàn thành ${a.completion}%${right}.`,
    });
  }
  const mastered = skills.filter((s) => s.state === "mastered");
  if (mastered.length)
    chips.push({
      key: "mastered",
      label: `Đã nắm ${mastered.length} kỹ năng`,
      text: `Em đã nắm vững: ${mastered.slice(0, 5).map((s) => s.name).join(", ")}.`,
    });
  return chips;
}

export function roadmapChips(skills: SkillCompetency[]): Chip[] {
  return skills
    .filter((s) => s.state === "not_mastered")
    .slice(0, 6)
    .map((s) => ({ key: s.skillId, label: s.name, text: `- Ôn lại: ${s.name}` }));
}

// A chip adds its sentence to the end of the box; the teacher edits it like any other text.
export function ChipRow({
  label,
  chips,
  disabled,
  onAdd,
}: {
  label: string;
  chips: Chip[];
  disabled: boolean;
  onAdd: (text: string) => void;
}) {
  if (!chips.length) return null;
  return (
    <div className="report-chips" role="group" aria-label={label}>
      {chips.map((c) => (
        <button key={c.key} type="button" className="filter-chip" disabled={disabled} onClick={() => onAdd(c.text)}>
          <Plus size={14} aria-hidden="true" /> {c.label}
        </button>
      ))}
    </div>
  );
}

export const appendLine = (current: string, line: string) =>
  current.trim() ? `${current.replace(/\s+$/, "")}${line.startsWith("-") ? "\n" : " "}${line}` : line;
