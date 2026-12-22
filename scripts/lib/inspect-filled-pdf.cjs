// Inspect PDFKit output with Node and the existing Poppler CLI tools. This is
// deliberately independent of the renderer's layout diagnostics.
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { inflateSync } = require('node:zlib');

const decodeXml = value => value.replace(/&#(x[\da-f]+|\d+);|&(amp|lt|gt|quot|apos);/gi, (_, number, entity) => number
  ? String.fromCodePoint(number[0].toLowerCase() === 'x' ? parseInt(number.slice(1), 16) : Number(number))
  : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[entity]);
const decodePdf = value => value.replace(/\\([()\\])/g, '$1');
const refs = value => [...value.matchAll(/(\d+) 0 R/g)].map(match => Number(match[1]));

function inspectFilledPdf(filename, bytes) {
  if (bytes) fs.writeFileSync(filename, bytes);
  const raw = (bytes || fs.readFileSync(filename)).toString('latin1');
  const objects = new Map([...raw.matchAll(/(?:^|\n)(\d+) 0 obj\r?\n([\s\S]*?)\r?\nendobj/g)].map(match => [Number(match[1]), match[2]]));
  const tree = [...objects.values()].find(body => /\/Type \/Pages\b/.test(body));
  const pageRefs = refs(tree?.match(/\/Kids\s*\[([^\]]*)\]/)?.[1] || '');
  const pageIndex = ref => pageRefs.indexOf(Number(ref)) + 1;
  const destinations = {};
  for (const body of objects.values()) for (const match of body.matchAll(/\(((?:\\.|[^)\\])*)\)\s*\[\s*(\d+) 0 R\s*\/XYZ/g)) {
    destinations[decodePdf(match[1])] = pageIndex(match[2]);
  }
  const outlines = [], links = [], fontSizes = [], images = [];
  for (const [ref, body] of objects) {
    if (/\/Title\s*\(/.test(body) && /\/Dest\s*\[/.test(body)) {
      const title = body.match(/\/Title\s*\(((?:\\.|[^)\\])*)\)/)?.[1];
      const target = body.match(/\/Dest\s*\[\s*(\d+) 0 R/);
      if (title && target) outlines.push({ title: decodePdf(title), page: pageIndex(target[1]) });
    }
    if (/\/Subtype \/Link\b/.test(body)) {
      const actionRef = body.match(/\/A\s+(\d+) 0 R/);
      const action = actionRef ? objects.get(Number(actionRef[1])) || '' : body;
      const name = action.match(/\/(?:Dest|D)\s*\(((?:\\.|[^)\\])*)\)/)?.[1];
      const target = action.match(/\/(?:Dest|D)\s*\[\s*(\d+) 0 R/);
      const source = pageRefs.findIndex(pageRef => refs(objects.get(pageRef)?.match(/\/Annots\s*\[([^\]]*)\]/)?.[1] || '').includes(ref)) + 1;
      links.push({ source, destination: name && decodePdf(name), page: target ? pageIndex(target[1]) : destinations[decodePdf(name || '')] });
    }
    if (/\/Subtype \/Image\b/.test(body)) images.push({ width: Number(body.match(/\/Width\s+(\d+)/)?.[1]), height: Number(body.match(/\/Height\s+(\d+)/)?.[1]) });
    const stream = body.match(/stream\r?\n([\s\S]*?)\r?\nendstream/);
    if (!stream) continue;
    let content = Buffer.from(stream[1], 'latin1');
    if (/\/FlateDecode\b/.test(body)) {
      try { content = inflateSync(content); } catch { continue; }
    }
    fontSizes.push(...[...content.toString('latin1').matchAll(/\/[\w]+\s+([\d.]+)\s+Tf\b/g)].map(match => Number(match[1])));
  }
  const bbox = execFileSync('pdftotext', ['-bbox', '-enc', 'UTF-8', filename, '-'], { encoding: 'utf8', maxBuffer: 24 * 1024 * 1024 });
  const pages = [...bbox.matchAll(/<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g)].map(match => ({
    width: Number(match[1]), height: Number(match[2]),
    words: [...match[3].matchAll(/<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">([\s\S]*?)<\/word>/g)].map(word => ({ x: Number(word[1]), y: Number(word[2]), right: Number(word[3]), bottom: Number(word[4]), text: decodeXml(word[5]) })),
  }));
  const fonts = execFileSync('pdffonts', [filename], { encoding: 'utf8' });
  return { pages, pageRefs, destinations, links, outlines, fontSizes, images, fonts,
    text: execFileSync('pdftotext', ['-raw', filename, '-'], { encoding: 'utf8', maxBuffer: 24 * 1024 * 1024 }) };
}

module.exports = { inspectFilledPdf };
