const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, WidthType, AlignmentType,
  HeadingLevel, PageBreak, Footer, Header, PageNumber, NumberFormat, TableOfContents, LevelFormat,
  BorderStyle, ShadingType, SectionType, VerticalAlign, TableLayoutType,
} = require("docx");
const CONTENT = require("./content");

const FONT = "Times New Roman";
const FIGDIR = path.join(__dirname, "figs");
const OUT = process.argv[2] || path.join(__dirname, "Smart_SDLC_Project_Report_Draft.docx");
const TEXT_W = 9026 - 0; // A4 width 11906 − left 1800 − right 1080 = 9026 DXA

// ─── references (IEEE, numbered by first citation) ─────────────────────
const REFS = {
  sommerville: "I. Sommerville, Software Engineering, 10th ed. Boston, MA, USA: Pearson, 2016.",
  pressman: "R. S. Pressman and B. R. Maxim, Software Engineering: A Practitioner's Approach, 9th ed. New York, NY, USA: McGraw-Hill, 2019.",
  brown2020: "T. B. Brown et al., \"Language models are few-shot learners,\" in Advances in Neural Information Processing Systems (NeurIPS), vol. 33, 2020, pp. 1877–1901.",
  chen2021: "M. Chen et al., \"Evaluating large language models trained on code,\" arXiv preprint arXiv:2107.03374, 2021.",
  hou2024: "X. Hou et al., \"Large language models for software engineering: A systematic literature review,\" ACM Transactions on Software Engineering and Methodology, vol. 33, no. 8, 2024.",
  fan2023: "A. Fan et al., \"Large language models for software engineering: Survey and open problems,\" in Proc. IEEE/ACM Int. Conf. Software Engineering: Future of Software Engineering (ICSE-FoSE), 2023, pp. 31–53.",
  berry2003: "D. M. Berry, E. Kamsties, and M. M. Krieger, From Contract Drafting to Software Specification: Linguistic Sources of Ambiguity. Univ. of Waterloo, 2003.",
  ieee830: "IEEE Recommended Practice for Software Requirements Specifications, IEEE Std 830-1998, 1998.",
  iso29148: "Systems and Software Engineering — Life Cycle Processes — Requirements Engineering, ISO/IEC/IEEE 29148:2018, 2018.",
  lami2005: "G. Lami, \"QuARS: A tool for analyzing requirements,\" Software Engineering Institute, Carnegie Mellon Univ., Tech. Rep. CMU/SEI-2005-TR-014, 2005.",
  arora2023: "C. Arora, J. Grundy, and M. Abdelrazek, \"Advancing requirements engineering through generative AI: Assessing the role of LLMs,\" arXiv preprint arXiv:2310.13976, 2023.",
  ronanki2023: "K. Ronanki, C. Berger, and J. Horkoff, \"Investigating ChatGPT's potential to assist in requirements elicitation processes,\" in Proc. 49th Euromicro Conf. Software Engineering and Advanced Applications (SEAA), 2023, pp. 354–361.",
  vaswani2017: "A. Vaswani et al., \"Attention is all you need,\" in Advances in Neural Information Processing Systems (NeurIPS), vol. 30, 2017.",
  peng2023: "S. Peng, E. Kalliamvakou, P. Cihon, and M. Demirer, \"The impact of AI on developer productivity: Evidence from GitHub Copilot,\" arXiv preprint arXiv:2302.06590, 2023.",
  ayewah2008: "N. Ayewah, W. Pugh, D. Hovemeyer, J. D. Morgenthaler, and J. Penix, \"Using static analysis to find bugs,\" IEEE Software, vol. 25, no. 5, pp. 22–29, 2008.",
  johnson2013: "B. Johnson, Y. Song, E. Murphy-Hill, and R. Bowdidge, \"Why don't software developers use static analysis tools to find bugs?\" in Proc. 35th Int. Conf. Software Engineering (ICSE), 2013, pp. 672–681.",
  semgrep: "Semgrep, Inc., \"Semgrep documentation.\" [Online]. Available: https://semgrep.dev/docs",
  eslint: "OpenJS Foundation, \"ESLint: Find and fix problems in your JavaScript code.\" [Online]. Available: https://eslint.org",
  pylint: "Python Code Quality Authority, \"Pylint documentation.\" [Online]. Available: https://pylint.readthedocs.io",
  bandit: "Python Code Quality Authority, \"Bandit documentation.\" [Online]. Available: https://bandit.readthedocs.io",
  radon: "M. Lacchia, \"Radon documentation.\" [Online]. Available: https://radon.readthedocs.io",
  mccabe1976: "T. J. McCabe, \"A complexity measure,\" IEEE Transactions on Software Engineering, vol. SE-2, no. 4, pp. 308–320, 1976.",
  owasp2021: "OWASP Foundation, \"OWASP Top 10: 2021.\" [Online]. Available: https://owasp.org/Top10/",
  li2022: "Z. Li et al., \"Automating code review activities by large-scale pre-training,\" in Proc. 30th ACM Joint European Software Engineering Conf. and Symp. Foundations of Software Engineering (ESEC/FSE), 2022, pp. 1035–1047.",
  schafer2024: "M. Schäfer, S. Nadi, A. Eghbali, and F. Tip, \"An empirical evaluation of using large language models for automated unit test generation,\" IEEE Transactions on Software Engineering, vol. 50, no. 1, pp. 85–105, 2024.",
  humble2010: "J. Humble and D. Farley, Continuous Delivery: Reliable Software Releases through Build, Test, and Deployment Automation. Boston, MA, USA: Addison-Wesley, 2010.",
  ghactions: "GitHub, Inc., \"GitHub Actions documentation.\" [Online]. Available: https://docs.github.com/actions",
  forsgren2018: "N. Forsgren, J. Humble, and G. Kim, Accelerate: The Science of Lean Software and DevOps. Portland, OR, USA: IT Revolution Press, 2018.",
  anvik2006: "J. Anvik, L. Hiew, and G. C. Murphy, \"Who should fix this bug?\" in Proc. 28th Int. Conf. Software Engineering (ICSE), 2006, pp. 361–370.",
  runeson2007: "P. Runeson, M. Alexandersson, and O. Nyholm, \"Detection of duplicate defect reports using natural language processing,\" in Proc. 29th Int. Conf. Software Engineering (ICSE), 2007, pp. 499–510.",
  salton1988: "G. Salton and C. Buckley, \"Term-weighting approaches in automatic text retrieval,\" Information Processing & Management, vol. 24, no. 5, pp. 513–523, 1988.",
  gotel1994: "O. C. Z. Gotel and A. C. W. Finkelstein, \"An analysis of the requirements traceability problem,\" in Proc. IEEE Int. Conf. Requirements Engineering (ICRE), 1994, pp. 94–101.",
  clelandhuang2012: "J. Cleland-Huang, O. Gotel, and A. Zisman, Eds., Software and Systems Traceability. London, U.K.: Springer, 2012.",
  openrouter: "OpenRouter, Inc., \"OpenRouter API documentation.\" [Online]. Available: https://openrouter.ai/docs",
};
const order = [];
const citeNum = (key) => {
  if (!REFS[key]) throw new Error(`Unknown citation ${key}`);
  if (!order.includes(key)) order.push(key);
  return order.indexOf(key) + 1;
};

// ─── inline markup → runs ──────────────────────────────────────────────
function runs(text, base = {}) {
  // collapse adjacent citations "{cite:a}{cite:b}" → "[1], [2]"
  text = text.replace(/((?:\{cite:[a-z0-9]+\})+)/g, (m) => {
    const keys = [...m.matchAll(/\{cite:([a-z0-9]+)\}/g)].map((x) => x[1]);
    return " [" + keys.map(citeNum).join("], [") + "]";
  }).replace(/\s+ \[/g, " [");
  const out = [];
  const re = /(\*\*[^*]+\*\*|\[\[[^\]]+\]\])/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), ...base }));
    const tok = m[0];
    if (tok.startsWith("**")) out.push(new TextRun({ text: tok.slice(2, -2), bold: true, ...base }));
    else out.push(new TextRun({ text: tok.slice(2, -2), highlight: "yellow", ...base }));
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), ...base }));
  return out;
}

const para = (text, opts = {}) => new Paragraph({ children: runs(text, opts.run), ...opts.p });
const center = (text, run = {}, p = {}) => new Paragraph({ alignment: AlignmentType.CENTER, children: runs(text, run), ...p });
const blank = (n = 1) => Array.from({ length: n }, () => new Paragraph({ children: [] }));

function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), data: b };
}

const border = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
const borders = { top: border, bottom: border, left: border, right: border };

function table(headers, rows, widths) {
  const total = widths.reduce((a, b) => a + b, 0);
  const cell = (text, w, head) =>
    new TableCell({
      width: { size: w, type: WidthType.DXA },
      borders,
      verticalAlign: VerticalAlign.CENTER,
      shading: head ? { type: ShadingType.CLEAR, color: "auto", fill: "D9D9D9" } : undefined,
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: [new Paragraph({
        alignment: head ? AlignmentType.CENTER : AlignmentType.LEFT,
        spacing: { line: 240, before: 0, after: 0 },
        children: runs(text, { size: 22, bold: head || undefined }),
      })],
    });
  return new Table({
    width: { size: total, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    alignment: AlignmentType.CENTER,
    rows: [
      new TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, widths[i], true)) }),
      ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell(c, widths[i], false)) })),
    ],
  });
}

// ─── body blocks ───────────────────────────────────────────────────────
function body() {
  const out = [];
  let firstH1 = true;
  for (const b of CONTENT) {
    switch (b.t) {
      case "h1":
        out.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: !firstH1, children: [new TextRun(b.text)] }));
        firstH1 = false;
        break;
      case "h2": out.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(b.text)] })); break;
      case "h3": out.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun(b.text)] })); break;
      case "p": out.push(para(b.text)); break;
      case "eq":
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 120 }, children: [new TextRun({ text: b.text, italics: true })] }));
        break;
      case "ul": b.items.forEach((i) => out.push(new Paragraph({ numbering: { reference: "bullets", level: 0 }, children: runs(i) }))); break;
      case "ol": {
        const ref = `num${out.length}`;
        numberingRefs.push(ref);
        b.items.forEach((i) => out.push(new Paragraph({ numbering: { reference: ref, level: 0 }, children: runs(i) })));
        break;
      }
      case "fig": {
        const img = pngSize(path.join(FIGDIR, b.file));
        const wPx = Math.round(Math.min(b.width, 6.2) * 96);
        const hPx = Math.round((wPx * img.h) / img.w);
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 120, after: 60, line: 240 },
          children: [new ImageRun({ type: "png", data: img.data, transformation: { width: wPx, height: hPx } })] }));
        out.push(new Paragraph({ style: "FigureCaption", children: [new TextRun(b.caption)] }));
        break;
      }
      case "ph": {
        if (b.caption) {
          out.push(new Table({ width: { size: 8000, type: WidthType.DXA }, columnWidths: [8000], alignment: AlignmentType.CENTER,
            rows: [new TableRow({ height: { value: 3600, rule: "atLeast" }, cantSplit: true, children: [new TableCell({ width: { size: 8000, type: WidthType.DXA }, borders, verticalAlign: VerticalAlign.CENTER,
              children: [new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, children: runs(b.text) })] })] })] }));
          out.push(new Paragraph({ style: "FigureCaption", spacing: { before: 120, after: 240 }, children: [new TextRun(b.caption)] }));
        } else {
          out.push(new Paragraph({ alignment: AlignmentType.CENTER, border: borders, spacing: { before: 120, after: 120 }, children: runs(b.text) }));
        }
        break;
      }
      case "tbl":
        out.push(new Paragraph({ style: "TableCaption", children: [new TextRun(b.caption)] }));
        out.push(table(b.headers, b.rows, b.widths));
        out.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
        break;
      case "refs":
        order.forEach((k, i) => out.push(new Paragraph({
          alignment: AlignmentType.LEFT,
          indent: { left: 567, hanging: 567 },
          spacing: { after: 100 },
          children: [new TextRun(`[${i + 1}]\t${REFS[k]}`)],
          tabStops: [{ type: "left", position: 567 }],
        })));
        break;
      default: throw new Error(b.t);
    }
  }
  return out;
}
const numberingRefs = [];
const bodyChildren = body();
const unused = Object.keys(REFS).filter((k) => !order.includes(k));
if (unused.length) console.warn("Uncited references:", unused.join(", "));

// ─── front matter ──────────────────────────────────────────────────────
const frontHeading = (t, pb = true) => new Paragraph({ style: "FrontHeading", pageBreakBefore: pb, children: [new TextRun(t)] });

const titlePage = [
  center("A MAJOR PROJECT REPORT ON", { size: 26, bold: true }, { spacing: { before: 0, after: 240 } }),
  center("SMART SDLC: AN AI-POWERED PLATFORM FOR END-TO-END SOFTWARE DEVELOPMENT LIFE CYCLE AUTOMATION", { size: 32, bold: true }, { spacing: { after: 360, line: 300 } }),
  center("Submitted in partial fulfilment of the requirements for the award of the degree of", { size: 24, italics: true }),
  center("BACHELOR OF TECHNOLOGY", { size: 26, bold: true }, { spacing: { before: 120 } }),
  center("in", { size: 24 }),
  center("[[Electronics & Telecommunication Engineering]]", { size: 26, bold: true }, { spacing: { after: 360 } }),
  center("Submitted by", { size: 24, italics: true }),
  center("[[Student Name]]", { size: 26, bold: true }),
  center("PRN: [[PRN Number]]   ·   Group No.: [[BTxx]]", { size: 24 }, { spacing: { after: 360 } }),
  center("Under the guidance of", { size: 24, italics: true }),
  center("[[Prof. / Dr. Guide Name]]", { size: 26, bold: true }, { spacing: { after: 360 } }),
  center("[[Insert institute logo here]]", { size: 22 }, { spacing: { after: 360 } }),
  center("Department of [[Electronics & Telecommunication Engineering]]", { size: 26, bold: true }),
  center("Bansilal Ramnath Agarwal Charitable Trust's", { size: 24 }),
  center("Vishwakarma Institute of Technology, Pune – 411037", { size: 28, bold: true }),
  center("Academic Year 2026–27", { size: 24, bold: true }, { spacing: { before: 240 } }),
];

const front = [
  frontHeading("CERTIFICATE", false),
  ...blank(2),
  new Paragraph({ alignment: AlignmentType.CENTER, border: borders, spacing: { before: 240, after: 240 },
    children: runs("[[Certificate of Major Project Completion — to be added later in the institute's format, signed by the guide, Head of Department and Director.]]") }),

  frontHeading("ACKNOWLEDGEMENT"),
  para("I would like to express my sincere gratitude to my project guide, [[Prof. / Dr. Guide Name]], for the guidance, encouragement and valuable feedback provided throughout this project. Their suggestions at every stage helped shape both the platform and this report."),
  para("I am grateful to [[Prof. / Dr. Name]], Head of the Department of [[Electronics & Telecommunication Engineering]], and to [[Prof. / Dr. Name]], Director, Vishwakarma Institute of Technology, Pune, for providing the facilities and an environment that made this work possible."),
  para("I also thank all the faculty members and staff of the department for their support, and my family and friends for their constant encouragement."),
  ...blank(2),
  new Paragraph({ alignment: AlignmentType.RIGHT, children: runs("[[Student Name]]", { bold: true }) }),
  new Paragraph({ alignment: AlignmentType.RIGHT, children: runs("PRN: [[PRN Number]]") }),

  frontHeading("ABSTRACT"),
  para("Software projects pass through six connected phases — requirements, design, development, testing, deployment and maintenance — yet each phase is usually supported by a separate tool that knows nothing about the others. As a result, the link between a requirement and the design, code, tests and defects related to it is lost, and quality problems are found late. Existing AI assistants improve individual activities such as writing code, but they do not check their output against what the software is supposed to do."),
  para("This project presents **Smart SDLC**, a web-based platform that automates and connects all six phases. Each phase consumes the approved output of the previous one, every artifact is versioned, and every design element, code finding, test, release blocker and maintenance issue is linked to requirement identifiers. The platform generates requirements from a document and scores their quality with explainable rules; produces an architecture, technology stack, data model and nine diagrams with a requirement coverage matrix; reviews a GitHub repository against the requirements and design by combining static analysis tools (Semgrep, ESLint, Pylint, Bandit, Radon) with a requirements-aware AI review; generates tests linked to requirements, runs them on GitHub Actions and classifies each failure; decides release readiness with a weighted, rule-based GO / NO-GO assessment; and prioritises maintenance issues. The system uses a React client, a Node.js/Express API, a Python FastAPI analysis service, MongoDB and hosted large language models, whose output is validated against strict schemas."),
  para("Evaluated on a demonstration e-commerce application with planted defects, the platform detected 9 of 10 code defects and all three requirement and design deviations, compared with 1 of 10 for a standard linter, and correctly issued a NO-GO decision that cited each blocking finding. The results show that validated AI output, combined with deterministic analysis in a traceable, phase-gated workflow, can give small teams much of the rigour of a mature engineering process."),
  new Paragraph({ spacing: { before: 240 }, children: runs("**Keywords:** Software Development Life Cycle, Large Language Models, Requirements Engineering, Static Analysis, Automated Testing, Release Readiness, Traceability") }),

  frontHeading("INDEX"),
  new TableOfContents("Index", { hyperlink: true, headingStyleRange: "1-2" }),

  frontHeading("LIST OF FIGURES"),
  new TableOfContents("List of Figures", { hyperlink: true, stylesWithLevels: [{ styleName: "Figure Caption", level: 1 }] }),

  frontHeading("LIST OF TABLES"),
  new TableOfContents("List of Tables", { hyperlink: true, stylesWithLevels: [{ styleName: "Table Caption", level: 1 }] }),
];

// ─── document ──────────────────────────────────────────────────────────
const pageNumFooter = () => new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 22 })] })] });
const page = { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1800, right: 1080, header: 708, footer: 708 } };

const doc = new Document({
  creator: "Smart SDLC project",
  title: "Smart SDLC: An AI-Powered SDLC Platform — Major Project Report",
  styles: {
    default: { document: { run: { font: FONT, size: 24 }, paragraph: { alignment: AlignmentType.JUSTIFIED, spacing: { line: 360, after: 120 } } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 32, bold: true }, paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 0, after: 360 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 28, bold: true }, paragraph: { alignment: AlignmentType.LEFT, spacing: { before: 280, after: 120 }, keepNext: true, outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 24, bold: true }, paragraph: { alignment: AlignmentType.LEFT, spacing: { before: 200, after: 80 }, keepNext: true, outlineLevel: 2 } },
      { id: "FrontHeading", name: "Front Heading", basedOn: "Normal", next: "Normal",
        run: { font: FONT, size: 32, bold: true }, paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 0, after: 360 }, keepNext: true } },
      { id: "FigureCaption", name: "Figure Caption", basedOn: "Normal", next: "Normal",
        run: { font: FONT, size: 22, bold: true }, paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 60, after: 240, line: 276 } } },
      { id: "TableCaption", name: "Table Caption", basedOn: "Normal", next: "Normal",
        run: { font: FONT, size: 22, bold: true }, paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 200, after: 100, line: 276 }, keepNext: true } },
    ],
  },
  numbering: {
    config: [
      { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
      ...numberingRefs.map((ref) => ({ reference: ref, levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] })),
    ],
  },
  features: { updateFields: true },
  sections: [
    { properties: { page: { ...page, borders: undefined } }, children: titlePage },
    { properties: { type: SectionType.NEXT_PAGE, page: { ...page, pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN } } }, footers: { default: pageNumFooter() }, children: front },
    {
      properties: { type: SectionType.NEXT_PAGE, page: { ...page, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } } },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "808080", space: 2 } }, children: [new TextRun({ text: "Smart SDLC: An AI-Powered SDLC Platform", italics: true, size: 20 })] })] }) },
      footers: { default: pageNumFooter() },
      children: bodyChildren,
    },
  ],
});

Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(OUT, buf); console.log("wrote", OUT, buf.length, "bytes;", order.length, "references"); });
