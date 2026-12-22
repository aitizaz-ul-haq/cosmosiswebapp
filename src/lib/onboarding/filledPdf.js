import PDFDocument from "pdfkit";
import path from "node:path";
import { buildOnboardingPdfModel } from "./pdfModel";

const ASSET_ROOT = path.join(process.cwd(), "public");
const FONT_ROOT = path.join(ASSET_ROOT, "fonts", "onboarding-pdf");
const REGULAR_FONT = path.join(FONT_ROOT, "Poppins-Regular.ttf");
const SEMIBOLD_FONT = path.join(FONT_ROOT, "Poppins-SemiBold.ttf");
const GENERATOR_LOGO = path.join(ASSET_ROOT, "images", "login_logo.png");
const PAGE = { width: 595.28, height: 841.89, margin: 45, bottom: 770 };
const WIDTH = PAGE.width - PAGE.margin * 2;
const INK = "#1A1A1A", MUTED = "#666666", RULE = "#CCCCD2", GREEN = "#17B89B", STRIP = "#EFEAFD";
const BODY_SIZE = 10.5, LABEL_SIZE = 9.5, LEADING = 13.5, LABEL_LEADING = 12.5;
const TABLE_PADDING = 3;
const clean = value => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");

// PDFKit retains the real pages for a final contents/footer pass. A measured
// contents reservation makes pagination stable without shrinking long records.
export async function renderFilledOnboardingPdf({ profile = {}, snapshot, person = {}, branding = {} }) {
  const companyName = clean(branding.companyName || profile.companyName);
  const model = buildOnboardingPdfModel({ profile: { ...profile, companyName }, snapshot, person });
  const submittedAt = new Date(model.submittedAt);
  const title = "Client Onboarding Form";
  const doc = new PDFDocument({ size: "A4", margin: 0, autoFirstPage: false, bufferPages: true,
    font: REGULAR_FONT, compress: true,
    info: { Title: title, Author: companyName || "Cosmosis", Subject: `Completed onboarding for ${model.clientName}`,
      CreationDate: submittedAt, ModDate: submittedAt },
  });
  doc.registerFont("FormRegular", REGULAR_FONT);doc.registerFont("FormSemibold", SEMIBOLD_FONT);
  const chunks = [];
  const finished = new Promise((resolve, reject) => {
    doc.on("data", chunk => chunks.push(chunk));doc.on("end", () => resolve(Buffer.concat(chunks)));doc.on("error", reject);
  });
  finished.catch(() => {});
  const layout = { pages: [], fields: [], headings: [], explanations: [], tables: [], sections: [], toc: [],
    typography: { bodySize: BODY_SIZE, labelSize: LABEL_SIZE, minimumSize: LABEL_SIZE },
    paginationPasses: 2, stablePagination: true, page: { ...PAGE } };
  let y = 0, currentSection = null, currentPage = null;
  const font = (bold = false, size = BODY_SIZE) => doc.font(bold ? "FormSemibold" : "FormRegular").fontSize(size);
  function wrap(value, width = WIDTH, size = BODY_SIZE, bold = false) {
    font(bold, size);
    const result = [];
    for (const paragraph of clean(value).split(/\r?\n/)) {
      if (!paragraph.trim()) { result.push("");continue; }
      let line = "";
      for (const word of paragraph.trim().split(/\s+/)) {
        const joined = line ? `${line} ${word}` : word;
        if (doc.widthOfString(joined) <= width) { line = joined;continue; }
        if (line) { result.push(line);line = ""; }
        for (const character of Array.from(word)) {
          if (line && doc.widthOfString(line + character) > width) { result.push(line);line = ""; }
          line += character;
        }
      }
      if (line) result.push(line);
    }
    return result.length ? result : [""];
  }
  function line(value, x, top, { size = BODY_SIZE, bold = false, color = INK, width = WIDTH, align = "left" } = {}) {
    const text = clean(value);
    font(bold, size).fillColor(color);
    // All wrapping uses the embedded font. Explicit lines prevent PDFKit from
    // silently adding pages while drawing in reserved header/footer space.
    const measured = doc.widthOfString(text);
    const start = align === "center" ? x + (width - measured) / 2 : align === "right" ? x + width - measured : x;
    doc.text(text, start, top, { lineBreak: false, width: Math.max(width, measured + 1) });
  }
  function rule(top, x = PAGE.margin, width = WIDTH, color = RULE, thickness = .55) {
    doc.moveTo(x, top).lineTo(x + width, top).lineWidth(thickness).strokeColor(color).stroke();
  }
  const images = new Map();
  function imageFit(source, x, top, width, height) {
    // Buffer sources are not cached by PDFKit; reuse one embedded object on all
    // pages so a large uploaded company logo does not multiply document size.
    if (!images.has(source)) images.set(source, doc.openImage(source));
    const image = images.get(source);
    const scale = Math.min(width / image.width, height / image.height);
    doc.image(image, x + (width - image.width * scale) / 2, top + (height - image.height * scale) / 2,
      { width: image.width * scale, height: image.height * scale });
  }
  const date = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit",
    minute: "2-digit", hourCycle: "h23", timeZone: "UTC" }).format(submittedAt).replace(",", " |") + " UTC";
  const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit",
    minute: "2-digit", hourCycle: "h23", timeZone: "UTC" }).format(submittedAt) + " UTC";
  const coverNames = wrap(model.clientName, WIDTH, 14, true);
  const extendedIdentity = coverNames.length > 4;
  const compactIdentity = person.username && wrap(person.username, WIDTH - 190, LABEL_SIZE, true).length <= 3
    ? clean(person.username) : "Client account";
  const runningName = wrap(model.clientName, WIDTH - 190, LABEL_SIZE, true).length > 3 ? compactIdentity : model.clientName;
  if (extendedIdentity) model.sections[0].blocks.unshift({ type: "paragraph", id: "client-display-name",
    text: `Client display name: ${model.clientName}`, phase: 1, section: 0 });
  function page(kind, section = currentSection, continuation = false) {
    if (layout.pages.length >= 2048) throw new Error("The completed onboarding form exceeds the PDF page limit.");
    doc.addPage();
    currentPage = { page: layout.pages.length + 1, kind, sectionId: section?.id || null,
      title: section?.title || (kind === "cover" ? title : "Contents"), phase: section?.phase || null,
      continuation, contentTop: 0, contentBottom: 0 };
    layout.pages.push(currentPage);y = 0;
    if (kind === "cover") return;
    if (branding.companyLogo) imageFit(branding.companyLogo, PAGE.margin, 10, 46, 46);
    else {
      const lines = wrap(companyName || "Client services", 200, LABEL_SIZE, true);
      lines.slice(0, 3).forEach((text, index) => line(text, PAGE.margin, 17 + index * LABEL_LEADING, { size: LABEL_SIZE, bold: true, width: 200 }));
    }
    line(title.toUpperCase(), PAGE.margin + 215, 30, { size: LABEL_SIZE, color: MUTED, width: WIDTH - 215, align: "right" });
    rule(66);
    const phaseNames = { 1: "PERSONAL DETAILS", 3: "FINANCIAL PROFILE", 4: "RISK PROFILE", 5: "DECLARATIONS & SIGNATURES", 6: "DOCUMENTATION CHECKLIST" };
    const caption = kind === "contents" ? "DOCUMENT GUIDE" : section.phase === 2
      ? "PHASES 1–2 / ADVISERS & SOURCE OF WEALTH" : `PHASE ${section.phase} / ${phaseNames[section.phase] || "ONBOARDING"}`;
    line(caption, PAGE.margin, 75, { size: LABEL_SIZE, bold: true, color: MUTED });
    y = 92;
    const pageTitle = `${kind === "contents" ? "Contents" : section.title}${continuation ? " (continued)" : ""}`;
    for (const text of wrap(pageTitle, WIDTH, 22, true)) { line(text, PAGE.margin, y, { size: 22, bold: true });y += 28; }
    y += 4;
    const names = wrap(runningName, WIDTH - 190, LABEL_SIZE, true);
    names.forEach((text, index) => line(text, PAGE.margin, y + index * LABEL_LEADING, { size: LABEL_SIZE, bold: true, color: MUTED, width: WIDTH - 190 }));
    line(date, PAGE.width - PAGE.margin - 185, y, { size: LABEL_SIZE, color: MUTED, width: 185, align: "right" });
    y += Math.max(1, names.length) * LABEL_LEADING + 20;
    currentPage.contentTop = y;currentPage.contentBottom = y;
  }
  function nextPage() { page("section", currentSection, true); }
  function touch(bottom = y) { currentPage.contentBottom = Math.max(currentPage.contentBottom, bottom); }
  function ensure(height) { if (y + height > PAGE.bottom) nextPage(); }
  function fieldRecord(field, x, top, width, height, continued = false) {
    for (const name of field.fieldIds || [field.name || field.id]) {
      const source = model.fields.find(node => node.name === name) || field;
      layout.fields.push({ name, type: source.type, page: currentPage.page, phase: source.phase || currentSection?.phase,
        x, y: top, width, height, continued, contentBottom: top + height, labelSize: LABEL_SIZE,
        applicable: source.applicable, answered: source.answered });
    }
  }
  function paragraph(block) {
    const lines = wrap(block.text || "", WIDTH, BODY_SIZE, block.bold);
    let offset = 0;
    while (offset < lines.length) {
      if (PAGE.bottom - y < LEADING * Math.min(2, lines.length - offset)) nextPage();
      let count = Math.min(lines.length - offset, Math.floor((PAGE.bottom - y) / LEADING));
      if (lines.length - offset - count === 1 && count > 2) count -= 1;
      const start = y, shown = lines.slice(offset, offset + count);
      shown.forEach(text => { line(text, PAGE.margin, y, { bold: block.bold, color: block.muted ? MUTED : INK });y += LEADING; });
      layout.explanations.push({ id: block.id, type: "paragraph", page: currentPage.page,
        phase: block.phase || currentSection?.phase, section: block.section ?? null, y: start, height: y - start, text: shown.join(" ") });
      touch();offset += count;
      if (offset < lines.length) nextPage();
    }
    y += 8;
  }
  function heading(block, next) {
    const lines = wrap(block.title, WIDTH - 16, BODY_SIZE, true);
    const height = Math.max(26, lines.length * LEADING + 12);
    let following = 42;
    if (next?.type === "paragraph") following = Math.min(3, wrap(next.text).length) * LEADING;
    if (next?.type === "table") following = tableHeader(next).height + firstRowHeight(next);
    ensure(height + 8 + following);
    doc.rect(PAGE.margin, y, WIDTH, height).fill(STRIP);
    doc.rect(PAGE.margin, y, 1.2, height).fill(GREEN);
    lines.forEach((text, index) => line(text, PAGE.margin + 8, y + 6 + index * LEADING, { bold: true, width: WIDTH - 16 }));
    layout.headings.push({ page: currentPage.page, title: block.title, y, height });
    y += height;touch();y += 7;
  }
  function fieldRow(block, question = false) {
    const fields = block.fields || [block.field];
    const weights = block.widths?.length === fields.length ? block.widths : fields.map(() => 1);
    const gap = fields.length === 1 ? 0 : 14;
    const available = WIDTH - gap * (fields.length - 1), total = weights.reduce((sum, value) => sum + value, 0);
    const columns = fields.map((field, index) => {
      const width = available * weights[index] / total;
      return { field, width, labels: wrap(field.label, width, LABEL_SIZE, true),
        values: wrap(question ? `Response: ${field.display}` : field.display, width, BODY_SIZE) };
    });
    let continued = false;
    while (columns.some(column => column.values.length)) {
      const labelHeight = Math.max(...columns.map(column => column.labels.length)) * LABEL_LEADING;
      const valueCount = Math.max(...columns.map(column => column.values.length));
      const fullHeight = labelHeight + 2 + valueCount * LEADING + 5;
      const freshCapacity = PAGE.bottom - currentPage.contentTop;
      if (!continued && fullHeight <= freshCapacity && y + fullHeight > PAGE.bottom) nextPage();
      ensure(labelHeight + 2 + LEADING * Math.min(valueCount, 2) + 5);
      let capacity = Math.max(1, Math.floor((PAGE.bottom - y - labelHeight - 7) / LEADING));
      if (valueCount - capacity === 1 && capacity > 2) capacity -= 1;
      const count = Math.min(valueCount, capacity), height = labelHeight + 2 + count * LEADING + 5;
      let x = PAGE.margin;
      for (const column of columns) {
        const top = y;
        column.labels.forEach((text, index) => line(text, x, top + index * LABEL_LEADING, { size: LABEL_SIZE, bold: true, width: column.width }));
        const shown = column.values.splice(0, count);
        shown.forEach((text, index) => line(text, x, top + labelHeight + 2 + index * LEADING, { width: column.width }));
        rule(top + height - 1, x, column.width);
        fieldRecord(column.field, x, top, column.width, height, continued);
        x += column.width + gap;
      }
      y += height;touch();y += question ? 11 : 5;
      if (columns.some(column => column.values.length)) { continued = true;nextPage(); }
    }
  }
  const cellText = cell => clean(typeof cell === "object" && cell !== null ? cell.text : cell);
  function tableColumns(block) {
    const weights = block.widths?.length === block.headers.length ? block.widths : block.headers.map(() => 1);
    const total = weights.reduce((sum, value) => sum + value, 0);
    return weights.map(value => WIDTH * value / total);
  }
  function tableHeader(block) {
    const widths = tableColumns(block);
    const lines = block.headers.map((header, index) => wrap(cellText(header), widths[index] - 12, LABEL_SIZE, true));
    return { widths, lines, height: Math.max(26, Math.max(...lines.map(cell => cell.length)) * LABEL_LEADING + 12) };
  }
  function firstRowHeight(block) {
    const first = block.rows?.[0], cells = first?.cells || first;
    if (!cells) return 0;
    const heights = tableColumns(block).map((width, index) => wrap(cellText(cells[index]), width - 12).length * LEADING + TABLE_PADDING * 2);
    // An unusually long row may continue, but its heading and first two lines
    // must stay with the table header rather than creating a stranded strip.
    const height = Math.max(...heights);
    return height + tableHeader(block).height + 34 > PAGE.bottom - currentPage.contentTop ? LEADING * 2 + TABLE_PADDING * 2 : height;
  }
  function table(block) {
    const header = tableHeader(block);
    function drawHeader() {
      const top = y;
      doc.rect(PAGE.margin, top, WIDTH, header.height).fill("#F5F5F7");
      let x = PAGE.margin;
      header.lines.forEach((lines, index) => {
        lines.forEach((text, row) => line(text, x + 6, top + 6 + row * LABEL_LEADING,
          { size: LABEL_SIZE, bold: true, width: header.widths[index] - 12 }));
        x += header.widths[index];
      });
      rule(top + header.height);
      layout.tables.push({ id: block.id, page: currentPage.page, y: top, height: header.height, header: true });
      y += header.height;touch();
    }
    ensure(header.height + firstRowHeight(block));drawHeader();
    for (const [rowIndex, row] of (block.rows || []).entries()) {
      const cells = row.cells || row;
      const content = header.widths.map((width, index) => ({ cell: cells[index],
        original: wrap(cellText(cells[index]), width - 12), lines: wrap(cellText(cells[index]), width - 12) }));
      let continued = false;
      while (content.some(cell => cell.lines.length)) {
        const lineCount = Math.max(...content.map(cell => cell.lines.length));
        const rowHeight = lineCount * LEADING + TABLE_PADDING * 2;
        const fresh = PAGE.bottom - currentPage.contentTop - header.height;
        if ((rowHeight <= fresh && y + rowHeight > PAGE.bottom) || PAGE.bottom - y < LEADING * Math.min(2, lineCount) + TABLE_PADDING * 2) {
          nextPage();drawHeader();
        }
        let count = Math.min(lineCount, Math.floor((PAGE.bottom - y - TABLE_PADDING * 2) / LEADING));
        if (lineCount - count === 1 && count > 2) count -= 1;
        if (count < 1) throw new Error("A document table cannot fit within the printable page.");
        const height = count * LEADING + TABLE_PADDING * 2, top = y;
        let x = PAGE.margin;
        for (let index = 0; index < content.length; index++) {
          const column = content[index], width = header.widths[index];
          const shown = column.lines.splice(0, count);
          // Keep short holder responses beside a warning that continues.
          const display = continued && shown.length === 0 && column.original.length <= 2 ? column.original : shown;
          display.forEach((text, row) => line(text, x + 6, top + TABLE_PADDING + row * LEADING, { bold: Boolean(column.cell?.bold), width: width - 12 }));
          for (const name of column.cell?.fieldIds || []) {
            const field = model.fields.find(field => field.name === name || field.id === name);
            if (field) fieldRecord(field, x, top, width, height, continued);
          }
          x += width;
        }
        rule(top + height);
        layout.tables.push({ id: block.id, rowId: row.id || String(rowIndex), page: currentPage.page,
          y: top, height, header: false, continued, text: content.map(column => cellText(column.cell)).join(" | ") });
        y += height;touch();
        if (content.some(cell => cell.lines.length)) { continued = true;nextPage();drawHeader(); }
      }
    }
    y += 10;
  }
  function signature(block) {
    const fields = block.fields || [block.signature, block.name, block.date].filter(Boolean);
    const height = fields.reduce((sum, field) => sum + wrap(field.label, WIDTH, LABEL_SIZE, true).length * LABEL_LEADING
      + wrap(field.display, WIDTH).length * LEADING + 12, 0) + 19;
    ensure(Math.min(height + 40, PAGE.bottom - currentPage.contentTop));
    heading({ title: block.title || `Account holder ${block.holder}`, id: block.id }, null);
    line(block.representation === "image" ? "Signature image as recorded" : "Signature recorded as typed text", PAGE.margin, y,
      { size: LABEL_SIZE, color: MUTED });
    y += 19;
    fields.forEach(field => fieldRow({ fields: [field] }));y += 10;
  }
  function cover() {
    page("cover");doc.addNamedDestination("cover");doc.outline.addItem(title);
    if (branding.companyLogo) imageFit(branding.companyLogo, (PAGE.width - 156) / 2, 165, 156, 156);
    else {
      const names = wrap(companyName || "Client services", WIDTH, 22, true);
      names.forEach((text, index) => line(text, PAGE.margin, 226 + index * 28, { size: 22, bold: true, align: "center" }));
    }
    font(true, 30);
    if (doc.widthOfString(title) > WIDTH) throw new Error("The cover title does not fit the document margins.");
    line(title, PAGE.margin, 382, { size: 30, bold: true, align: "center" });
    rule(468, (PAGE.width - 70) / 2, 70, GREEN, .7);y = 497;
    for (const text of extendedIdentity ? wrap(compactIdentity, WIDTH, 14, true) : coverNames) {
      line(text, PAGE.margin, y, { size: 14, bold: true, align: "center" });y += 20;
    }
    if (extendedIdentity) {
      line("Full client display name recorded in personal details", PAGE.margin, y, { size: LABEL_SIZE, color: MUTED, align: "center" });
      y += 18;
    }
    y += 6;
    line(`Submitted ${longDate}`, PAGE.margin, y, { size: LABEL_SIZE, color: MUTED, align: "center" });y += 58;
    line("Personal details / Financial profile / Declarations", PAGE.margin, y, { size: LABEL_SIZE, color: MUTED, align: "center" });y += 42;
    imageFit(GENERATOR_LOGO, (PAGE.width - 96) / 2, y, 96, 48);y += 59;
    line("Generated by Cosmosis", PAGE.margin, y, { size: LABEL_SIZE, color: MUTED, align: "center" });touch(y + 15);
    if (y + 15 > PAGE.bottom) throw new Error("The client display name is too long for the document cover.");
  }
  try {
    cover();
    // A four-digit page-number column fits even the renderer's page limit, so
    // populating final numbers cannot change the measured contents pagination.
    const contents = [];
    let rows = [], used = 0;
    page("contents");
    doc.addNamedDestination("contents", "XYZ", PAGE.margin, 75, null);doc.outline.addItem("Contents");
    const contentsTop = y, contentsCapacity = PAGE.bottom - contentsTop;
    for (const section of model.sections) {
      const titleLines = wrap(section.title, WIDTH - 94, 11, true);
      const subtitleLines = section.description || section.subtitle ? wrap(section.description || section.subtitle, WIDTH - 94, LABEL_SIZE) : [];
      const height = Math.max(49, titleLines.length * 15 + subtitleLines.length * LABEL_LEADING + 17);
      if (used + height > contentsCapacity && rows.length) {
        contents.push({ page: currentPage.page, top: contentsTop, rows });rows = [];used = 0;page("contents");
      }
      rows.push({ section, titleLines, subtitleLines, height });used += height;
    }
    contents.push({ page: currentPage.page, top: contentsTop, rows });
    for (const section of model.sections) {
      currentSection = section;page("section", section);
      const destination = `section-${section.id}`;
      doc.addNamedDestination(destination, "XYZ", PAGE.margin, 75, null);doc.outline.addItem(section.title);
      const entry = { id: section.id, title: section.title, page: currentPage.page, destination };
      layout.sections.push(entry);layout.toc.push({ ...entry });
      for (let index = 0; index < section.blocks.length; index++) {
        const block = section.blocks[index];
        if (block.type === "heading") heading(block, section.blocks[index + 1]);
        else if (block.type === "paragraph") paragraph(block);
        else if (block.type === "fieldRow") fieldRow(block);
        else if (block.type === "question") fieldRow(block, true);
        else if (block.type === "table") table(block);
        else if (block.type === "signature") signature(block);
        else throw new Error(`Unsupported onboarding document block: ${block.type}`);
      }
    }
    let item = 0;
    for (const contentsPage of contents) {
      doc.switchToPage(contentsPage.page - 1);currentPage = layout.pages[contentsPage.page - 1];y = contentsPage.top;
      for (const row of contentsPage.rows) {
        const top = y, destination = layout.sections.find(entry => entry.id === row.section.id);
        line(String(++item).padStart(2, "0"), PAGE.margin, y, { size: LABEL_SIZE, bold: true, color: MUTED, width: 28 });
        row.titleLines.forEach((text, index) => line(text, PAGE.margin + 34, y + index * 15, { size: 11, bold: true, width: WIDTH - 94 }));
        let subY = y + row.titleLines.length * 15 + 3;
        row.subtitleLines.forEach(text => { line(text, PAGE.margin + 34, subY, { size: LABEL_SIZE, color: MUTED, width: WIDTH - 94 });subY += LABEL_LEADING; });
        line(destination.page, PAGE.width - PAGE.margin - 40, y, { size: 11, bold: true, width: 40, align: "right" });
        doc.goTo(PAGE.margin, y, WIDTH, row.height, destination.destination, { Border: [0, 0, 0] });
        y += row.height;rule(y - 8);touch();
        layout.toc.find(entry => entry.id === row.section.id).bounds = { page: currentPage.page, x: PAGE.margin, y: top, width: WIDTH, height: row.height };
      }
    }
    const range = doc.bufferedPageRange();
    for (let index = 0; index < range.count; index++) {
      doc.switchToPage(index);rule(785);
      const coverPage = layout.pages[index].kind === "cover";
      line(coverPage ? "Private & confidential" : title, PAGE.margin, 803, { size: LABEL_SIZE, color: MUTED, width: 210 });
      if (!coverPage) imageFit(GENERATOR_LOGO, (PAGE.width - 72) / 2, 791, 72, 36);
      line(`Page ${index + 1} of ${range.count}`, PAGE.width - PAGE.margin - 110, 803,
        { size: LABEL_SIZE, color: MUTED, width: 110, align: "right" });
    }
    doc.end();
    const bytes = await finished;
    if (bytes.length > 12 * 1024 * 1024) throw new Error("The completed onboarding PDF exceeds the document storage limit.");
    return { bytes, pageCount: range.count, layout };
  } catch (error) { doc.destroy(error);throw error; }
}
