import PDFDocument from "pdfkit";
import path from "node:path";
import { ONBOARDING_PHASES, formatOnboardingAnswer, isFieldApplicable, isJointAnswers } from "./contract";
import { getFormExplanations, getFormFieldPresentation } from "./formExplanations";

const FONT_ROOT = path.join(process.cwd(), "public", "fonts", "onboarding-pdf");
const REGULAR_FONT = path.join(FONT_ROOT, "Poppins-Regular.ttf");
const BOLD_FONT = path.join(FONT_ROOT, "Poppins-SemiBold.ttf");
const PAGE = { width: 595.28, height: 841.89, margin: 34, footer: 30 };
const GAP = 10;
const CELL_WIDTH = (PAGE.width - PAGE.margin * 2 - GAP * 2) / 3;
const CELL_HEIGHT = 112;
const INK = "#263047", MUTED = "#69738A", TEAL = "#159C89", BORDER = "#DCE3EC";
const clean = (value) => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");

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
  const chunks = [], layout = { pages: [], fields: [], headings: [], explanations: [], columnCount: 3,
    cellWidth: CELL_WIDTH, cellHeight: CELL_HEIGHT };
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
    if (y + height + 9 + CELL_HEIGHT > bottom) page(true, false);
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
        const caption = definition.optionLabels?.[option] || formatOnboardingAnswer(definition, option);
        const choice = { radio: definition.type === "radio", selected: present && value === option };
        wrap(caption, CELL_WIDTH - 31, 7.7).forEach((line, index) => parts.push({ text: line, size: 7.7, height: 11.2, indent: 12,
          group: option, optionChoice: choice, choice: index === 0 ? choice : null }));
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
  function cardLabels(definition, continued) {
    const caption = `${continued ? definition.baseLabel || definition.label : definition.label}${continued ? " (continued)" : ""}`;
    let size = 7.5, lines = wrap(caption, CELL_WIDTH - 18, size, true);
    while (lines.length * size * 1.4 > 63 && size > 6) {
      size -= .25;lines = wrap(caption, CELL_WIDTH - 18, size, true);
    }
    return { lines, size, lineHeight: size * 1.4 };
  }
  function card(definition, parts, column, continued) {
    const x = PAGE.margin + column * (CELL_WIDTH + GAP);
    const labels = cardLabels(definition, continued);
    const labelHeight = labels.lines.length * labels.lineHeight;
    doc.roundedRect(x, y, CELL_WIDTH, CELL_HEIGHT, 5).lineWidth(.6).fillAndStroke("#FFFFFF", BORDER);
    labels.lines.forEach((line, index) => textLine(line, x + 9, y + 8 + index * labels.lineHeight, labels.size, true, MUTED, CELL_WIDTH - 18));
    const bodyTop = y + 9 + labelHeight + 6;
    doc.moveTo(x + 9, bodyTop - 3).lineTo(x + CELL_WIDTH - 9, bodyTop - 3).lineWidth(.35).strokeColor("#E9EDF2").stroke();
    let lineY = bodyTop;
    for (const part of parts) {
      if (part.choice) checkbox(x + 9, lineY, part.choice);
      textLine(part.text, x + 9 + part.indent, lineY, part.size, false, part.color || INK, CELL_WIDTH - 18 - part.indent);
      lineY += part.height;
    }
    layout.fields.push({ name: definition.name, page: layout.pages.length, phase: phase.phase, column, x, y,
      width: CELL_WIDTH, height: CELL_HEIGHT, continued, lines: parts.length,
      contentBottom: lineY, labelSize: labels.size });
  }
  function fieldsGrid(fields, answers, context) {
    let cards = [];
    const flush = () => {
      if (!cards.length) return;
      if (y + CELL_HEIGHT > bottom) page(true);
      cards.forEach((entry, column) => card(entry.definition, entry.parts, column, entry.continued));
      y += CELL_HEIGHT + GAP;cards = [];
    };
    for (const source of fields) {
      const definition = { ...source, baseLabel: source.label, ...getFormFieldPresentation(source.name, { companyName }) };
      const parts = partsFor(definition, answers, isFieldApplicable(definition, answers, context));
      let continued = false;
      while (parts.length) {
        const labels = cardLabels(definition, continued);
        let used = 25 + labels.lines.length * labels.lineHeight, count = 0;
        while (count < parts.length && used + parts[count].height <= CELL_HEIGHT) { used += parts[count].height;count += 1; }
        // Keep a complete option together whenever it fits in a fresh box.
        // Exceptionally long choices continue with their selection marker.
        if (count < parts.length && parts[count].group !== undefined && parts[count - 1]?.group === parts[count].group) {
          let start = count - 1;
          while (start > 0 && parts[start - 1].group === parts[count].group) start -= 1;
          if (start > 0) count = start;
        }
        if (!count) throw new Error("A form field label cannot fit inside a standard PDF field box.");
        const fragment = parts.splice(0, count);
        if (!fragment[0].choice && fragment[0].optionChoice) fragment[0] = { ...fragment[0], choice: fragment[0].optionChoice };
        cards.push({ definition, parts: fragment, continued });
        continued = true;
        if (cards.length === 3) flush();
      }
    }
    flush();
  }
  function explanationText(text, block, section, { bold = false, size = 8, indent = 0 } = {}) {
    const lineHeight = size * 1.5;
    const lines = wrap(text, PAGE.width - PAGE.margin * 2 - indent, size, bold);
    let segment = null;
    for (const line of lines) {
      if (y + lineHeight > bottom) page(true);
      if (!segment || segment.page !== layout.pages.length) {
        segment = { id: block.id, type: block.type, page: layout.pages.length, phase: phase.phase, section,
          y, height: 0, text: "" };
        layout.explanations.push(segment);
      }
      textLine(line, PAGE.margin + indent, y, size, bold, bold ? INK : MUTED, PAGE.width - PAGE.margin * 2 - indent);
      y += lineHeight;segment.height += lineHeight;segment.text += `${line} `;
    }
    y += 6;
  }
  function explanationTable(block, section) {
    const headers = block.headers || [];
    const rows = block.rows || [];
    const columns = Math.max(headers.length, ...rows.map((row) => row.length));
    if (!columns) return;
    const width = (PAGE.width - PAGE.margin * 2) / columns, lineHeight = 10.8;
    const draw = (cells, isHeader = false) => {
      const lines = Array.from({ length: columns }, (_, index) => wrap(cells[index] ?? "", width - 14, 7.2, isHeader));
      while (lines.some((cell) => cell.length)) {
        if (y + lineHeight + 12 > bottom) {
          page(true);
          if (!isHeader && headers.length) draw(headers, true);
        }
        const capacity = Math.max(1, Math.floor((bottom - y - 12) / lineHeight));
        const count = Math.min(capacity, Math.max(...lines.map((cell) => cell.length)));
        const height = count * lineHeight + 12;
        const shown = lines.map((cell) => cell.splice(0, count));
        shown.forEach((cell, index) => {
          const x = PAGE.margin + index * width;
          doc.rect(x, y, width, height).lineWidth(.4).fillAndStroke(isHeader ? "#EDF6F3" : "#FFFFFF", BORDER);
          cell.forEach((line, row) => textLine(line, x + 7, y + 5 + row * lineHeight, 7.2, isHeader, isHeader ? TEAL : MUTED, width - 14));
        });
        layout.explanations.push({ id: block.id, type: "table", page: layout.pages.length, phase: phase.phase,
          section, y, height, header: isHeader, text: shown.map((cell) => cell.join(" ")).join(" | ") });
        y += height;
      }
    };
    if (headers.length) draw(headers, true);
    rows.forEach((row) => draw(row));
    y += 10;
  }
  function explanations(section, position) {
    for (const block of getFormExplanations(phase.phase, section, { companyName })) {
      if ((block.position || "before") !== position) continue;
      if (block.title) explanationText(block.title, block, section, { bold: true, size: 8.5 });
      if (block.type === "table") explanationTable(block, section);
      else if (block.type === "list") for (const item of block.items || []) explanationText(`• ${item}`, block, section, { indent: 6 });
      else explanationText(block.text || "", block, section);
    }
  }
  const joint = isJointAnswers(snapshotAnswers(snapshot, 1));
  for (const definition of ONBOARDING_PHASES) {
    phase = definition;sectionTitle = "";page(false);
    const answers = snapshotAnswers(snapshot, phase.phase);
    explanations(null, "before");
    for (const section of phase.sections) {
      sectionTitle = section.title;heading(section.title);
      explanations(section.index, "before");
      fieldsGrid(section.fields, answers, { isJoint: joint });
      explanations(section.index, "after");
      y += 6;
    }
    explanations(null, "after");
    if (phase.phase === 6 && Array.isArray(snapshot.documents) && snapshot.documents.length) {
      sectionTitle = "Submitted Documents";heading(sectionTitle);
      const fields = snapshot.documents.map((document, index) => ({ name: `document.${index}`, label: `Document ${index + 1} — ${document.category || "Other Documents"}` }));
      const values = Object.fromEntries(fields.map((field, index) => [field.name, clean(snapshot.documents[index].name || "Document")]));
      fieldsGrid(fields, values, {});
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
