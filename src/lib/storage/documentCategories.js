export const DOCUMENT_CATEGORIES = Object.freeze([
  "Identity", "Proof of Address", "Financial Profile", "Source of Funds",
  "Source of Wealth", "Acknowledgments", "Additional Documents", "Other Documents",
]);

export function normalizeDocumentCategory(value) {
  if (value === undefined || value === null || value === "") return "Other Documents";
  return typeof value === "string" && DOCUMENT_CATEGORIES.includes(value.trim()) ? value.trim() : null;
}
