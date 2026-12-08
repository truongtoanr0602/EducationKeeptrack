// Builds the defence report (.docx) from content.js. Usage: node build.js <out.docx>
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType,
  ShadingType, ImageRun, PageBreak, Footer, PageNumber, NumberFormat, TableOfContents, LevelFormat, BorderStyle,
  SectionType, VerticalAlign, TabStopType, PageOrientation, TableLayoutType,
} = require("docx");
const content = require("./content.js");

const FONT = "Times New Roman";
const SIZE = 26; // 13 pt
const LINE = 312; // 1.3 lines
const PAGE_W = 11906, PAGE_H = 16838; // A4
const M = { top: 1134, bottom: 1134, left: 1701, right: 1134 }; // 2 cm, 3 cm left
const TEXT_W = PAGE_W - M.left - M.right; // 9071 DXA
const DIR = __dirname;

const run = (text, o = {}) => new TextRun({ text, font: FONT, size: o.size ?? SIZE, bold: o.bold, italics: o.italics, allCaps: o.caps });
// **bold** and *italic* inside a string become runs.
function runs(text, o = {}) {
  const out = [];
  for (const part of String(text).split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/).filter(Boolean)) {
    if (part.startsWith("`")) out.push(new TextRun({ text: part.slice(1, -1), font: "Courier New", size: (o.size ?? SIZE) - 4, bold: o.bold }));
    else if (part.startsWith("**")) out.push(run(part.slice(2, -2), { ...o, bold: true }));
    else if (part.startsWith("*")) out.push(run(part.slice(1, -1), { ...o, italics: true }));
    else out.push(run(part, o));
  }
  return out;
}
const para = (text, o = {}) => new Paragraph({
  children: runs(text, o), alignment: o.align ?? AlignmentType.JUSTIFIED,
  indent: o.noIndent ? undefined : { firstLine: 567 }, spacing: { line: LINE, after: 120 }, keepNext: o.keepNext,
  style: o.style,
});
const center = (text, o = {}) => new Paragraph({ children: runs(text, o), alignment: AlignmentType.CENTER, spacing: { line: LINE, after: o.after ?? 120, before: o.before ?? 0 } });

let chapter = 0, fig = 0, tab = 0;
const figures = [];
function heading(level, text) {
  const map = { 1: HeadingLevel.HEADING_1, 2: HeadingLevel.HEADING_2, 3: HeadingLevel.HEADING_3 };
  return new Paragraph({ heading: map[level], children: [run(text, { size: level === 1 ? 32 : level === 2 ? 28 : 26, bold: true })], ...(level === 1 ? { pageBreakBefore: true, alignment: AlignmentType.CENTER } : {}) });
}
function cell(text, width, o = {}) {
  return new TableCell({
    width: { size: width, type: WidthType.DXA }, verticalAlign: VerticalAlign.CENTER,
    shading: o.head ? { type: ShadingType.CLEAR, fill: "D9E2F3", color: "auto" } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: String(text).split("\n").map((line) => new Paragraph({ children: runs(line, { size: 24, bold: o.head }), alignment: o.head ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { line: 276 } })),
  });
}
function table(t) {
  const total = t.widths.reduce((a, b) => a + b, 0);
  const widths = t.widths.map((w) => Math.round((w / total) * TEXT_W));
  widths[widths.length - 1] += TEXT_W - widths.reduce((a, b) => a + b, 0);
  const border = { style: BorderStyle.SINGLE, size: 4, color: "808080" };
  return new Table({
    width: { size: TEXT_W, type: WidthType.DXA }, columnWidths: widths, layout: TableLayoutType.FIXED,
    borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border },
    rows: [
      new TableRow({ tableHeader: true, children: t.head.map((h, i) => cell(h, widths[i], { head: true })) }),
      ...t.rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, widths[i])) })),
    ],
  });
}
function caption(kind, text) {
  const n = kind === "Hình" ? ++fig : ++tab;
  return new Paragraph({ style: kind === "Hình" ? "HinhCaption" : "BangCaption", alignment: AlignmentType.CENTER,
    spacing: { before: 60, after: 200 }, keepNext: kind === "Bảng",
    children: [run(`${kind} ${chapter}.${n}. `, { bold: true, size: 24 }), run(text, { italics: true, size: 24 })] });
}
function image(file, widthCm, maxHcm = 21) {
  const buf = fs.readFileSync(path.join(DIR, file));
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20); // PNG IHDR
  let width = Math.round((widthCm / 2.54) * 96);
  let height = Math.round((width * h) / w);
  const maxH = Math.round((maxHcm / 2.54) * 96);
  if (height > maxH) { width = Math.round((width * maxH) / height); height = maxH; }
  return new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 120, after: 0 },
    children: [new ImageRun({ type: "png", data: buf, transformation: { width, height } })] });
}

function block(b) {
  if (b.h1) { chapter = b.chapter ?? chapter + 1; fig = 0; tab = 0; return [heading(1, b.h1)]; }
  if (b.h2) return [heading(2, b.h2)];
  if (b.h3) return [heading(3, b.h3)];
  if (b.p) return [para(b.p)];
  if (b.ul) return b.ul.map((x) => new Paragraph({ children: runs(x), numbering: { reference: "bullets", level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: { line: LINE, after: 60 } }));
  if (b.ol) { const ref = "num" + Math.random().toString(36).slice(2, 7); numberingRefs.push(ref);
    return b.ol.map((x) => new Paragraph({ children: runs(x), numbering: { reference: ref, level: 0 }, alignment: AlignmentType.JUSTIFIED, spacing: { line: LINE, after: 60 } })); }
  if (b.table) return [...(b.table.caption ? [caption("Bảng", b.table.caption)] : []), table(b.table), new Paragraph({ spacing: { after: 120 }, children: [] })];
  if (b.fig) return [image(b.fig, b.width ?? 15.5), caption("Hình", b.caption)];
  if (b.figs) return b.figs.flatMap((f) => [image(f.fig, f.width ?? 15.5), caption("Hình", f.caption)]);
  if (b.grid) {
    const cols = b.cols ?? 2, w = Math.floor(TEXT_W / cols), none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
    const rows = [];
    for (let i = 0; i < b.grid.length; i += cols) rows.push(new TableRow({ cantSplit: true, children: b.grid.slice(i, i + cols).map((g) => new TableCell({ width: { size: w, type: WidthType.DXA }, children: [image(g.fig, g.width ?? 7, g.maxH ?? 11), caption("Hình", g.caption)] })) }));
    return [new Table({ width: { size: w * cols, type: WidthType.DXA }, columnWidths: Array(cols).fill(w), borders: { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none }, rows })];
  }
  if (b.land) return [{ landscape: [...(b.intro ? [para(b.intro)] : []), image(b.land, 24.5, 14.5), caption("Hình", b.caption)] }];
  if (b.pagebreak) return [new Paragraph({ children: [new PageBreak()] })];
  throw new Error("unknown block " + JSON.stringify(b).slice(0, 80));
}
const numberingRefs = [];

// ---------- front matter ----------
const info = content.info;
function cover(sub) {
  const border = { style: BorderStyle.DOUBLE, size: 12, color: "1F3864", space: 10 };
  const lines = [
    center("BỘ GIÁO DỤC VÀ ĐÀO TẠO", { bold: true }),
    center(info.school.toUpperCase(), { bold: true }),
    center(info.faculty.toUpperCase(), { bold: true, after: 600 }),
    center("———— ✦ ————", { after: 600 }),
    center(sub ? "BÁO CÁO ĐỒ ÁN HỌC PHẦN" : "ĐỒ ÁN HỌC PHẦN", { bold: true, size: 30 }),
    center(info.course.toUpperCase(), { bold: true, size: 28, after: 500 }),
    center("ĐỀ TÀI:", { bold: true }),
    center(info.title, { bold: true, size: 32, after: 700 }),
    new Paragraph({ tabStops: [{ type: TabStopType.LEFT, position: 3400 }], spacing: { line: LINE, after: 80 }, indent: { left: 900 },
      children: [run("Giảng viên hướng dẫn:", { bold: true }), run("\t" + info.advisor)] }),
    new Paragraph({ spacing: { line: LINE, after: 80 }, indent: { left: 900 }, children: [run("Sinh viên thực hiện:", { bold: true })] }),
    ...info.members.map((m) => new Paragraph({ tabStops: [{ type: TabStopType.LEFT, position: 3400 }, { type: TabStopType.LEFT, position: 6600 }], spacing: { line: LINE, after: 40 }, indent: { left: 900 },
      children: [run("\t" + m), run("\tMSSV: ..................")] })),
    new Paragraph({ spacing: { line: LINE, after: 80, before: 80 }, indent: { left: 900 }, tabStops: [{ type: TabStopType.LEFT, position: 3400 }],
      children: [run("Lớp:", { bold: true }), run("\t..............................")] }),
    center(info.place, { bold: true, before: 1400 }),
  ];
  return lines;
}
function fronts() {
  const blocks = [];
  // Comment pages
  for (const who of ["NHẬN XÉT CỦA GIẢNG VIÊN HƯỚNG DẪN", "NHẬN XÉT CỦA GIẢNG VIÊN PHẢN BIỆN"]) {
    if (blocks.length) blocks.push(new Paragraph({ children: [new PageBreak()] }));
    blocks.push(center(who, { bold: true, size: 28, after: 240 }));
    for (let i = 0; i < 24; i++) blocks.push(new Paragraph({ spacing: { line: 360 }, children: [run(".".repeat(118), { size: 22 })] }));
    blocks.push(new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: 240 }, children: [run("Hà Nội, ngày ..... tháng ..... năm 2026", { italics: true })] }));
    blocks.push(new Paragraph({ alignment: AlignmentType.RIGHT, indent: { right: 900 }, children: [run("Giảng viên (ký, ghi rõ họ tên)", { bold: true })] }));
  }
  for (const [title, paras] of [["LỜI CẢM ƠN", content.thanks], ["LỜI CAM ĐOAN", content.pledge]]) {
    blocks.push(new Paragraph({ children: [new PageBreak()] }));
    blocks.push(center(title, { bold: true, size: 28, after: 240 }));
    for (const p of paras) blocks.push(para(p));
    blocks.push(new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: 240 }, children: [run("Hà Nội, tháng 12 năm 2026", { italics: true })] }));
    blocks.push(new Paragraph({ alignment: AlignmentType.RIGHT, indent: { right: 900 }, children: [run("Nhóm sinh viên thực hiện", { bold: true })] }));
  }
  blocks.push(new Paragraph({ children: [new PageBreak()] }));
  blocks.push(center("MỤC LỤC", { bold: true, size: 28, after: 240 }));
  blocks.push(new TableOfContents("Mục lục", { hyperlink: true, headingStyleRange: "1-3" }));
  blocks.push(new Paragraph({ children: [new PageBreak()] }));
  blocks.push(center("DANH MỤC HÌNH VẼ", { bold: true, size: 28, after: 240 }));
  blocks.push(new TableOfContents("Danh mục hình", { hyperlink: true, stylesWithLevels: [{ styleName: "HinhCaption", level: 1 }] }));
  blocks.push(new Paragraph({ children: [new PageBreak()] }));
  blocks.push(center("DANH MỤC BẢNG BIỂU", { bold: true, size: 28, after: 240 }));
  blocks.push(new TableOfContents("Danh mục bảng", { hyperlink: true, stylesWithLevels: [{ styleName: "BangCaption", level: 1 }] }));
  blocks.push(new Paragraph({ children: [new PageBreak()] }));
  blocks.push(center("DANH MỤC THUẬT NGỮ VIẾT TẮT", { bold: true, size: 28, after: 240 }));
  chapter = 0;
  blocks.push(table({ head: ["Viết tắt", "Đầy đủ", "Ý nghĩa"], widths: [18, 37, 45], rows: content.abbrev }));
  return blocks;
}

const bodySections = [[]];
for (const item of content.body.flatMap(block)) {
  if (item && item.landscape) { bodySections.push({ landscape: item.landscape }); bodySections.push([]); }
  else bodySections[bodySections.length - 1].push(item);
}
const footer = new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 24 })] })] });
const page = { size: { width: PAGE_W, height: PAGE_H }, margin: M };
const front = fronts();
const frontClean = front;

const doc = new Document({
  creator: "Nhóm đồ án Education Keeptrack",
  title: info.title,
  styles: {
    default: { document: { run: { font: FONT, size: SIZE } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 32, bold: true, color: "000000" }, paragraph: { spacing: { before: 240, after: 360 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 28, bold: true, color: "000000" }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true, outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 26, bold: true, italics: true, color: "000000" }, paragraph: { spacing: { before: 180, after: 100 }, keepNext: true, outlineLevel: 2 } },
      { id: "HinhCaption", name: "HinhCaption", basedOn: "Normal", run: { font: FONT, size: 24 } },
      { id: "BangCaption", name: "BangCaption", basedOn: "Normal", run: { font: FONT, size: 24 } },
    ],
  },
  numbering: { config: [
    { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "–", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
    ...numberingRefs.map((reference) => ({ reference, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] })),
  ] },
  sections: [
    { properties: { page: { ...page, borders: { pageBorderTop: { style: BorderStyle.DOUBLE, size: 12, color: "1F3864", space: 24 }, pageBorderBottom: { style: BorderStyle.DOUBLE, size: 12, color: "1F3864", space: 24 }, pageBorderLeft: { style: BorderStyle.DOUBLE, size: 12, color: "1F3864", space: 24 }, pageBorderRight: { style: BorderStyle.DOUBLE, size: 12, color: "1F3864", space: 24 } } } }, children: cover(false) },
    { properties: { type: SectionType.NEXT_PAGE, page }, children: cover(true) },
    { properties: { type: SectionType.NEXT_PAGE, page: { ...page, pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN } } }, footers: { default: footer }, children: frontClean },
    ...bodySections.filter((x) => x.landscape || x.length).map((x, i) => x.landscape
      ? { properties: { type: SectionType.NEXT_PAGE, page: { size: { width: PAGE_W, height: PAGE_H, orientation: PageOrientation.LANDSCAPE }, margin: M } }, footers: { default: footer }, children: x.landscape }
      : { properties: { type: SectionType.NEXT_PAGE, page: { ...page, ...(i === 0 ? { pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } } : {}) } }, footers: { default: footer }, children: x }),
  ],
});
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(process.argv[2], buf); console.log("written", process.argv[2], `${chapter} chương`); });
