import React from 'react';
import 'katex/dist/katex.min.css';
import { MathText } from './MathText';

interface QuestionStemProps {
  text: string;
  className?: string;
}

// The recurring instruction templates the bank actually uses (found live via
// a frequency query across the whole table — "Choose the correct answer"
// alone covers 541 rows, "Hisoblang" 109, etc.). Deliberately a whitelist,
// not a generic "split on the first sentence-ending period" heuristic — a
// generic version misfires constantly on this data: initials ("N.I.
// Vavilovning..."), abbreviations ("Mr. Lonely"), decimals, and multi-clause
// problem statements that just happen to contain an early period all look
// identical to a real instruction boundary without knowing the specific
// templates in advance. Anchored at the start of the string only.
const INSTRUCTION_PATTERNS: RegExp[] = [
  /^choose the best alternative to replace the underlined words?/i,
  /^choose the (correct|best|right) answer/i,
  /^choose the (appropriate|right) (preposition|article|title|form)/i,
  /^choose the (synonym|antonym) of the underlined word/i,
  /^choose the appropriate antonym( to| of)? the underlined word/i,
  /^choose the word which is out of the logic/i,
  /^find the words? which (is|are) out of the logic/i,
  /^find the synonym of the following words?/i,
  /^read the text and answer the questions according to it/i,
  /^hisoblang/i,
  /^soddalashtiring/i,
  /^tenglamani yeching/i,
  /^tengsizlikni yeching/i,
  /^nuqtalar o.rniga mos javobni tanlang/i,
  /^qaysi javobda berilgan so.zlar o.zaro ma.nodosh hisoblanadi/i,
  /^har uchala parchada ham ishtirok etgan/i,
  /^определите/i,
];

/** Finds the split point right after a known instruction template's own trailing period, or null if this text doesn't start with one. */
function findInstructionSplit(text: string): { lead: string; tail: string } | null {
  const matched = INSTRUCTION_PATTERNS.find((p) => p.test(text));
  if (!matched) return null;

  const prefixMatch = text.match(matched);
  if (!prefixMatch) return null;
  const prefixEnd = prefixMatch[0].length;

  // The instruction's own closing punctuation is typically right at (or a
  // few characters past, for "...preposition" -> "...prepositions.") the
  // matched prefix — search a short window, not the whole string, so this
  // can never accidentally grab LATER, unrelated punctuation deep in the
  // actual statement. Usually a period, but some rows use a colon instead
  // (verified live — "Find the synonym of the following word:Beautiful").
  const searchWindow = text.slice(prefixEnd, prefixEnd + 15);
  const periodIdx = searchWindow.search(/[.:]/);
  if (periodIdx === -1) return null;

  const splitAt = prefixEnd + periodIdx + 1;
  const lead = text.slice(0, splitAt).trim();
  const tail = text.slice(splitAt).trim();
  if (!tail) return null;

  return { lead, tail };
}

/**
 * The source text has single `\n` characters every ~15-20 words purely
 * from how the original PDF was line-wrapped on extraction — not real
 * paragraph breaks (verified live: a lighthouse-keepers passage broke into
 * 12 forced short lines because of this, one per original PDF line). Naively
 * preserving every `\n` (needed so genuine paragraph/list breaks still show
 * — 755 rows verified to have real `\n\n` structure) rendered every passage
 * as a choppy stack of half-lines instead of flowing, wrapped text. Folds
 * single newlines into spaces so text wraps naturally at the container's
 * width, while a real paragraph break (2+ newlines in a row) still is one.
 */
function normalizeParagraphBreaks(text: string): string {
  const PARA_MARKER = ' PARA_BREAK ';
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\n{2,}/g, PARA_MARKER)
    .replace(/\n/g, ' ')
    .split(PARA_MARKER)
    .join('\n\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/**
 * Reading-comprehension questions (498 rows, verified live — e.g.
 * "Read the text and answer... \"...passage...\" In this context, ...")
 * store the instruction, the quoted passage, and the actual question as one
 * unbroken string, all rendered bold together — unreadable, and the
 * passage doesn't need to be bold at all. Splits on the first/last `"` in
 * the text: everything outside stays bold (instruction + actual question),
 * the quoted passage renders separately at normal weight in its own block.
 * Nested quotes inside the passage (e.g. a quoted word like "facebook")
 * don't break this — only the outermost pair matters, found via
 * indexOf/lastIndexOf.
 *
 * For the (far more common) case with no quotes at all — a plain
 * instruction template immediately followed by the actual test content,
 * e.g. "Choose the correct answer. Your pencils wouldn't break if..." — the
 * whole thing rendered bold together read as one run-on block with no
 * visual distinction between the meta-instruction and the actual content.
 * findInstructionSplit handles that case; only the recognized instruction
 * stays bold, the actual statement renders at normal weight. Anything that
 * matches neither renders exactly as before (unchanged, safe default).
 */
export const QuestionStem: React.FC<QuestionStemProps> = ({ text, className }) => {
  const firstQuote = text.indexOf('"');
  const lastQuote = text.lastIndexOf('"');

  if (firstQuote !== -1 && lastQuote > firstQuote) {
    const lead = text.slice(0, firstQuote).trim();
    const passage = normalizeParagraphBreaks(text.slice(firstQuote, lastQuote + 1));
    const tail = text.slice(lastQuote + 1).trim();

    return (
      <div className="space-y-3">
        {lead && (
          <h3 className={`font-semibold ${className ?? ''}`}>
            <MathText text={lead} />
          </h3>
        )}
        <p className="font-normal text-[15px] text-gray-800 dark:text-gray-200 neu-inset dark:bg-gray-900 dark:border dark:border-gray-800 rounded-[20px] p-4 sm:p-5 leading-7 whitespace-pre-line">
          <MathText text={passage} />
        </p>
        {tail && (
          <h3 className={`font-semibold ${className ?? ''}`}>
            <MathText text={tail} />
          </h3>
        )}
      </div>
    );
  }

  const instructionSplit = findInstructionSplit(text);
  if (instructionSplit) {
    return (
      <div className="space-y-2">
        <h3 className={`font-semibold ${className ?? ''}`}>
          <MathText text={instructionSplit.lead} />
        </h3>
        <p className={`font-normal ${className ?? ''}`}>
          <MathText text={instructionSplit.tail} />
        </p>
      </div>
    );
  }

  return (
    <h3 className={`font-semibold ${className ?? ''}`}>
      <MathText text={text} />
    </h3>
  );
};
