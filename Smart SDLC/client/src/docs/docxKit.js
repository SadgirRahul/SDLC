import {
  AlignmentType,
  BorderStyle,
  Footer,
  HeadingLevel,
  ImageRun,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

/*
 * Small building blocks for the generated Word documents (docx library).
 * Sizes are in half-points (22 = 11 pt).
 */

export const BRAND = "185FA5";
const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4];

/** Heading; `offset` pushes it down a level when a document is nested in the combined pack. */
export const h = (level, text, offset = 0) => new Paragraph({ heading: HEADINGS[Math.min(level - 1 + offset, 3)], spacing: { before: 240, after: 120 }, children: [new TextRun(String(text))] });

export const p = (text, opts = {}) =>
  new Paragraph({
    spacing: { after: 120 },
    alignment: opts.align,
    children: (Array.isArray(text) ? text : [text]).map((t) => (typeof t === "string" ? new TextRun({ text: t, italics: opts.italics, color: opts.color, size: opts.size }) : t)),
  });

export const b = (text) => new TextRun({ text: String(text), bold: true });
export const run = (text, o = {}) => new TextRun({ text: String(text ?? ""), ...o });

export const bullet = (text, level = 0) =>
  new Paragraph({ bullet: { level }, spacing: { after: 60 }, children: (Array.isArray(text) ? text : [text]).map((t) => (typeof t === "string" ? new TextRun(t) : t)) });

export const bullets = (items) => items.filter(Boolean).map((t) => bullet(t));

export const pageBreak = () => new Paragraph({ children: [new PageBreak()] });

export const toc = () => [
  new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Contents")] }),
  new TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-3" }),
  p("If the contents list is empty, right-click it in Word and choose Update Field.", { italics: true, color: "64748B", size: 18 }),
];

const cellParas = (content, header) =>
  (Array.isArray(content) ? content : [content]).flatMap((x) =>
    x instanceof Paragraph
      ? [x]
      : String(x ?? "")
          .split("\n")
          .map((line) => new Paragraph({ children: [new TextRun({ text: line, bold: header, color: header ? "FFFFFF" : undefined, size: 18 })] }))
  );

const cell = (content, { header, width, fill } = {}) =>
  new TableCell({
    width: width ? { size: width, type: WidthType.PERCENTAGE } : undefined,
    shading: header ? { type: ShadingType.CLEAR, color: "auto", fill: BRAND } : fill ? { type: ShadingType.CLEAR, color: "auto", fill } : undefined,
    margins: { top: 50, bottom: 50, left: 90, right: 90 },
    children: cellParas(content, header),
  });

/** Table with a coloured header row. Cells are strings, numbers, Paragraphs or arrays of them. */
export const table = (head, rows, widths) =>
  new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ tableHeader: true, children: head.map((x, i) => cell(x, { header: true, width: widths?.[i] })) }),
      ...(rows.length ? rows : [head.map((_, i) => (i === 0 ? "None" : ""))]).map(
        (r, k) => new TableRow({ children: r.map((x, i) => cell(x, { width: widths?.[i], fill: k % 2 ? "F1F5F9" : undefined })) })
      ),
    ],
  });

/** Two-column key/value table. */
export const kv = (pairs) =>
  new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: pairs
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .map(([k, v]) => new TableRow({ children: [cell(k, { width: 30, fill: "E6F1FB" }), cell(String(v), { width: 70 })] })),
  });

/** Monospace block (schema code etc.). */
export const code = (text, maxLines = 220) => {
  const lines = String(text || "").split("\n");
  const shown = lines.slice(0, maxLines);
  if (lines.length > maxLines) shown.push(`… ${lines.length - maxLines} more line(s) omitted`);
  return shown.map(
    (line) =>
      new Paragraph({
        spacing: { after: 0 },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: "F1F5F9" },
        children: [new TextRun({ text: line || " ", font: "Consolas", size: 16 })],
      })
  );
};

/** Centred image scaled to fit the page width (600 px) and a maximum height. */
export const figure = (img, caption, { maxWidth = 600, maxHeight = 760 } = {}) => {
  if (!img) return [p(`[${caption}: the diagram could not be rendered]`, { italics: true, color: "B91C1C" })];
  const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120 },
      children: [new ImageRun({ type: "png", data: img.data, transformation: { width: Math.round(img.width * scale), height: Math.round(img.height * scale) } })],
    }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [new TextRun({ text: caption, italics: true, size: 18, color: "475569" })] }),
  ];
};

/** Title page. */
export const cover = ({ title, subtitle, project, lines = [] }) => [
  new Paragraph({ spacing: { before: 2400 }, children: [] }),
  new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: title, bold: true, size: 52, color: BRAND })] }),
  subtitle ? new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120 }, children: [new TextRun({ text: subtitle, size: 28, color: "475569" })] }) : null,
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 600, after: 600 },
    border: { top: { style: BorderStyle.SINGLE, size: 6, color: BRAND, space: 12 }, bottom: { style: BorderStyle.SINGLE, size: 6, color: BRAND, space: 12 } },
    children: [new TextRun({ text: project, bold: true, size: 36 })],
  }),
  ...lines.map((l) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 80 }, children: [new TextRun({ text: l, size: 22, color: "334155" })] })),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 1600 }, children: [new TextRun({ text: "Generated by Smart SDLC", italics: true, size: 20, color: "64748B" })] }),
  pageBreak(),
].filter(Boolean);

export const footer = (label) =>
  new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: `${label}  ·  Page `, size: 16, color: "64748B" }), new TextRun({ children: [PageNumber.CURRENT], size: 16, color: "64748B" })],
      }),
    ],
  });

export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "—");
export const yesNo = (v) => (v ? "Yes" : "No");
