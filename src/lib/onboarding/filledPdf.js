import PDFDocument from "pdfkit";
import path from "node:path";
import { ONBOARDING_PHASES, isFieldApplicable, isJointAnswers } from "./contract";

const FONT_ROOT = path.join(process.cwd(), "public", "fonts", "onboarding-pdf");
const REGULAR_FONT = path.join(FONT_ROOT, "Poppins-Regular.ttf");
const BOLD_FONT = path.join(FONT_ROOT, "Poppins-SemiBold.ttf");
const PAGE = { width: 595.28, height: 841.89, margin: 34, footer: 30 };
const GAP = 10;
const CELL_WIDTH = (PAGE.width - PAGE.margin * 2 - GAP * 2) / 3;
const INK = "#263047", MUTED = "#69738A", TEAL = "#159C89", BORDER = "#DCE3EC";
const clean = (value) => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
const readableOption = (value) => ({ yes: "Yes", no: "No", discretionary: "Discretionary", execution_only: "Execution Only", none: "None", low: "Low", medium: "Medium", high: "High" }[value] || value);

function snapshotAnswers(snapshot, phase) {
  const saved = snapshot.phases.find((entry) => Number(entry.phase) === phase);
  return Object.fromEntries((saved?.answers || []).map((entry) => [entry.name, entry.value]));
}

// Render every defined field, including unselected choices and non-applicable
// blanks. Values come only from the immutable submitted answer snapshot.
export async function renderFilledOnboardingPdf({ profile = {}, snapshot, person = {} }) {
  if (!snapshot?.submittedAt || !Array.isArray(snapshot.phases)
    || !ONBOARDING_PHASES.every(({ phase }) => snapshot.phases.some((entry) => Number(entry.phase) === phase && entry.completedAt && Array.isArray(entry.answers)))) {
    throw new Error("A complete submitted onboarding snapshot is required to create the filled form.");
  }
  const submittedAt = new Date(snapshot.submittedAt);
  if (!Number.isFinite(submittedAt.getTime())) throw new Error("The submitted onboarding date is invalid.");
  const clientName = clean(person.fullName || person.username || "Client");
  const companyName = clean(profile.companyName || "");
  const doc = new PDFDocument({ size: "A4", margin: 0, autoFirstPage: false, bufferPages: true,
    font: REGULAR_FONT, compress: true,
    info: { Title: "Filled Onboarding Form", Author: companyName || "Cosmosis", Subject: `Completed onboarding for ${clientName}`, CreationDate: submittedAt, ModDate: submittedAt },
  });
  doc.registerFont("FormRegular", REGULAR_FONT);doc.registerFont("FormBold", BOLD_FONT);
  const chunks = [], layout = { pages: [], fields: [], headings: [], columnCount: 3 };
  const finished = new Promise((resolve, reject) => { doc.on("data", (chunk) => chunks.push(chunk));doc.on("end", () => resolve(Buffer.concat(chunks)));doc.on("error", reject); });
  let y = 0, phase = null, sectionTitle = "";
  const bottom = PAGE.height - PAGE.footer - 10;
  const font = (bold, size) => doc.font(bold ? "FormBold" : "FormRegular").fontSize(size);
  function wrap(text, width, size, bold = false) {
    font(bold, size);
    const lines = [];
    for (const paragraph of clean(text).split(/\r?\n/)) {
      if (!paragraph.trim()) { lines.push("");continue; }
      let line = "";
      for (const word of paragraph.trim().split(/\s+/)) {
        const joined = line ? `${line} ${word}` : word;
        if (doc.widthOfString(joined) <= width) { line = joined;continue; }
        if (line) { lines.push(line);line = ""; }
        if (doc.widthOfString(word) <= width) { line = word;continue; }
        for (const character of Array.from(word)) {
          if (line && doc.widthOfString(line + character) > width) { lines.push(line);line = ""; }
          line += character;
        }
      }
      if (line) lines.push(line);
    }
    return lines.length ? lines : [""];
  }
  function textLine(text, x, top, size, bold = false, color = INK, width = PAGE.width) {
    font(bold, size).fillColor(color).text(clean(text), x, top, { width, lineBreak: false, height: size * 1.7 });
  }
  function page(continued = false, repeatSection = true) {
    if (layout.pages.length >= 2048) throw new Error("The completed onboarding form exceeds the PDF page limit.");
    doc.addPage();
    const pageNumber = layout.pages.length + 1;
    layout.pages.push({ page: pageNumber, phase: phase.phase, continuation: continued });
    textLine("COSMOSIS", PAGE.margin, 25, 9, true, TEAL);
    textLine("Filled Onboarding Form", PAGE.width - PAGE.margin - 182, 25, 8.5, true, MUTED, 182);
    doc.moveTo(PAGE.margin, 44).lineTo(PAGE.width - PAGE.margin, 44).lineWidth(.6).strokeColor(BORDER).stroke();
    y = 57;
    for (const line of wrap(clientName, PAGE.width - PAGE.margin * 2, 11, true)) { textLine(line, PAGE.margin, y, 11, true);y += 15; }
    const meta = [companyName, `Submitted ${submittedAt.toISOString().replace("T", " ").slice(0, 16)} UTC`].filter(Boolean).join("  |  ");
    for (const line of wrap(meta, PAGE.width - PAGE.margin * 2, 7.5)) { textLine(line, PAGE.margin, y, 7.5, false, MUTED);y += 11; }
    y += 10;
    const title = `Phase ${phase.phase}: ${phase.name}${continued ? " (continued)" : ""}`;
    for (const line of wrap(title, PAGE.width - PAGE.margin * 2, 15, true)) { textLine(line, PAGE.margin, y, 15, true, TEAL);y += 21; }
    y += 9;
    if (continued && repeatSection && sectionTitle) heading(`${sectionTitle} (continued)`, true);
    return pageNumber;
  }
  function heading(title, continuation = false) {
    const lines = wrap(title, PAGE.width - PAGE.margin * 2 - 16, 9, true), height = lines.length * 13 + 14;
    if (y + height + 52 > bottom) page(true, false);
    doc.roundedRect(PAGE.margin, y, PAGE.width - PAGE.margin * 2, height, 5).fill("#EDF6F3");
    lines.forEach((line, index) => textLine(line, PAGE.margin + 8, y + 6 + index * 13, 9, true, TEAL));
    layout.headings.push({ page: layout.pages.length, phase: phase.phase, title, continuation, y, height });
    y += height + 9;
  }
  function partsFor(definition, answers, applicable) {
    const present = applicable && Object.hasOwn(answers, definition.name);
    const value = present ? answers[definition.name] : "";
    const parts = [];
    if (Array.isArray(definition.options)) {
      for (const option of definition.options) {
        wrap(readableOption(option), CELL_WIDTH - 31, 7.7).forEach((line, index) => parts.push({ text: line, size: 7.7, height: 11.2, indent: 12,
          choice: index === 0 ? { radio: definition.type === "radio", selected: present && value === option } : null }));
      }
    } else if (definition.type === "checkbox") {
      for (const [label, expected] of [["Yes", true], ["No", false]]) parts.push({ text: label, size: 8, height: 12, indent: 12, choice: { selected: present && value === expected } });
    } else {
      for (const line of wrap(present && value !== "" ? value : "—", CELL_WIDTH - 18, 9)) parts.push({ text: line, size: 9, height: 12.6, indent: 0 });
    }
    if (!applicable) parts.push({ text: "Not applicable", size: 6.8, height: 10, color: MUTED, indent: 0 });
    return parts;
  }
  function checkbox(x, top, choice) {
    doc.lineWidth(.65).strokeColor(choice.selected ? TEAL : "#8992A3");
    if (choice.radio) {
      doc.circle(x + 3, top + 5, 3).stroke();
      if (choice.selected) doc.circle(x + 3, top + 5, 1.6).fill(TEAL);
    } else {
      doc.roundedRect(x, top + 2, 6.5, 6.5, .8).stroke();
      if (choice.selected) doc.moveTo(x + 1.3, top + 5.2).lineTo(x + 2.8, top + 7).lineTo(x + 5.4, top + 3.3).lineWidth(.9).strokeColor(TEAL).stroke();
    }
  }
  function card(definition, parts, column, count, continued) {
    const x = PAGE.margin + column * (CELL_WIDTH + GAP);
    const caption = `${definition.label}${continued ? " (continued)" : ""}`;
    const labels = wrap(caption, CELL_WIDTH - 18, 7.5, true);
    const labelHeight = labels.length * 10.5;
    const bodyHeight = parts.slice(0, count).reduce((total, part) => total + part.height, 0);
    const height = 9 + labelHeight + 7 + bodyHeight + 9;
    doc.roundedRect(x, y, CELL_WIDTH, height, 5).lineWidth(.6).fillAndStroke("#FFFFFF", BORDER);
    labels.forEach((line, index) => textLine(line, x + 9, y + 8 + index * 10.5, 7.5, true, MUTED, CELL_WIDTH - 18));
    const bodyTop = y + 9 + labelHeight + 6;
    doc.moveTo(x + 9, bodyTop - 3).lineTo(x + CELL_WIDTH - 9, bodyTop - 3).lineWidth(.35).strokeColor("#E9EDF2").stroke();
    let lineY = bodyTop;
    for (const part of parts.slice(0, count)) {
      if (part.choice) checkbox(x + 9, lineY, part.choice);
      textLine(part.text, x + 9 + part.indent, lineY, part.size, false, part.color || INK, CELL_WIDTH - 18 - part.indent);
      lineY += part.height;
    }
    layout.fields.push({ name: definition.name, page: layout.pages.length, phase: phase.phase, column, x, y, width: CELL_WIDTH, height, continued, lines: count });
    return height;
  }
  function row(fields, answers, context) {
    const states = fields.map((definition) => ({ definition, parts: partsFor(definition, answers, isFieldApplicable(definition, answers, context)), continued: false }));
    while (states.some((state) => state.parts.length)) {
      const required = states.map((state) => state.parts.length ? 25 + wrap(state.definition.label + (state.continued ? " (continued)" : ""), CELL_WIDTH - 18, 7.5, true).length * 10.5 + state.parts.reduce((total, part) => total + part.height, 0) : 0);
      const tallest = Math.max(...required);
      if (y + tallest > bottom && y > 185) page(true);
      let rowHeight = 0;
      const available = bottom - y;
      states.forEach((state, column) => {
        if (!state.parts.length) return;
        const labels = wrap(state.definition.label + (state.continued ? " (continued)" : ""), CELL_WIDTH - 18, 7.5, true);
        let used = 25 + labels.length * 10.5, count = 0;
        while (count < state.parts.length && used + state.parts[count].height <= available) { used += state.parts[count].height;count += 1; }
        if (!count) throw new Error("A form field cannot fit inside the PDF page.");
        rowHeight = Math.max(rowHeight, card(state.definition, state.parts, column, count, state.continued));
        state.parts.splice(0, count);state.continued = true;
      });
      y += rowHeight + GAP;
      if (states.some((state) => state.parts.length)) page(true);
    }
  }
  const joint = isJointAnswers(snapshotAnswers(snapshot, 1));
  for (const definition of ONBOARDING_PHASES) {
    phase = definition;sectionTitle = "";page(false);
    const answers = snapshotAnswers(snapshot, phase.phase);
    for (const section of phase.sections) {
      sectionTitle = section.title;heading(section.title);
      for (let index = 0; index < section.fields.length; index += 3) row(section.fields.slice(index, index + 3), answers, { isJoint: joint });
      y += 6;
    }
    if (phase.phase === 6 && Array.isArray(snapshot.documents) && snapshot.documents.length) {
      sectionTitle = "Submitted Documents";heading(sectionTitle);
      const fields = snapshot.documents.map((document, index) => ({ name: `document.${index}`, label: `Document ${index + 1} — ${document.category || "Other Documents"}` }));
      const values = Object.fromEntries(fields.map((field, index) => [field.name, clean(snapshot.documents[index].name || "Document")]));
      for (let index = 0; index < fields.length; index += 3) row(fields.slice(index, index + 3), values, {});
    }
  }
  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(index);
    const entry = layout.pages[index];
    textLine(`Phase ${entry.phase}  |  ${clientName}`, PAGE.margin, PAGE.height - 23, 6.8, false, MUTED, PAGE.width - PAGE.margin * 2 - 100);
    textLine(`Page ${index + 1} of ${range.count}`, PAGE.width - PAGE.margin - 85, PAGE.height - 23, 6.8, false, MUTED, 85);
  }
  doc.end();
  const bytes = await finished;
  if (bytes.length > 12 * 1024 * 1024) throw new Error("The completed onboarding PDF exceeds the document storage limit.");
  return { bytes, pageCount: range.count, layout };
}
