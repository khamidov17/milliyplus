/**
 * Every one of the 914 question rows that carries an `explanation` in the live
 * bank holds the literal import placeholder below, not a worked solution — it
 * is what the bulk document importer writes when a PDF had no solution text.
 * Rendering it under a "Bosqichma-bosqich yechim" heading tells a student the
 * platform has a step-by-step solution and then shows them a debug string, so
 * every student-facing surface filters through this first.
 */
const IMPORT_PLACEHOLDERS = new Set(['(uploaded from document)', '(uploaded from image)', 'n/a', '-']);

export function realExplanation(value: string | null | undefined): string | null {
  const text = (value ?? '').trim();
  if (!text || IMPORT_PLACEHOLDERS.has(text.toLowerCase())) return null;
  return text;
}
