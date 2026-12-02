/**
 * Conservative equivalence for auto-graded open responses.
 *
 * Decimal comma/dot and simple fractions are compared numerically, so
 * `25/2`, `12.5`, and `12,5` are equivalent. Other answers use Unicode,
 * case, apostrophe, whitespace and harmless trailing-punctuation
 * normalization. We intentionally do not evaluate arbitrary expressions.
 */
export function normalizeTextAnswer(value: string): string {
  return value
    .normalize('NFKC')
    .trim()
    .toLocaleLowerCase('uz')
    .replace(/[ʻʼ’`]/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/g, '')
    .trim();
}

function parseSimpleNumber(value: string): number | null {
  // "6 2/3" is a mixed number, not 62/3; mathCore() handles it.
  if (/^\s*-?\d+\s+\d+\s*\/\s*\d+\s*$/.test(value)) return null;
  const compact = normalizeTextAnswer(value).replace(/\s+/g, '').replace(/−/g, '-');
  const decimal = '[+-]?(?:\\d+(?:[.,]\\d+)?|[.,]\\d+)';
  const fractionMatch = compact.match(new RegExp(`^(${decimal})/(${decimal})$`));
  if (fractionMatch) {
    const numerator = Number(fractionMatch[1].replace(',', '.'));
    const denominator = Number(fractionMatch[2].replace(',', '.'));
    if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return null;
    return numerator / denominator;
  }
  if (!new RegExp(`^${decimal}$`).test(compact)) return null;
  const parsed = Number(compact.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Keys transcribed from answer sheets carry the setter's labels and units
 * ("S_ABC = 196", "a+b = 8", "4 ta", "24 m", "45°") and worked chains
 * ("128/5 = 25,6"); a student types the bare value. Only the last link of a
 * chain is kept, and never for a multi-answer value ("y = 4x − 6; y = 2 − 4x").
 */
function mathCore(value: string): string {
  // Superscripts first: NFKC in normalizeTextAnswer would flatten ² into a bare 2.
  let s = normalizeTextAnswer(value.replace(/²/g, '^2').replace(/³/g, '^3'))
    .replace(/[−–]/g, '-')
    .replace(/[·×]/g, '*')
    .replace(/sqrt/g, '√')
    .replace(/pi/g, 'π');
  if (!s.includes(';') && s.includes('=')) s = s.slice(s.lastIndexOf('=') + 1);
  s = s.replace(/(\d|π|\))\s*(?:ta(?: ildiz(?:ga ega)?)?|m|sm|km|l|litr|daqiqa|soat|\$|°|so'm)$/, '$1').trim();
  // A mixed number ("6 2/3") only means addition while the space is still there.
  s = s.replace(/^(-?)(\d+)\s+(\d+\/\d+)$/, '$1($2+$3)');
  return s.replace(/\s+/g, '');
}

/**
 * A small arithmetic evaluator for what a maths key actually contains:
 * integers, decimals (comma or dot), + - * / ^, parentheses, √, π, e, and
 * implicit multiplication (2√3, 16π, 2(√3-1)). Anything else — a variable, a
 * function name, an interval — returns null and falls back to text equality.
 */
function evaluateMath(input: string): number | null {
  const src = input.replace(/\s+/g, '');
  if (!src || /[^0-9.,+\-*/^()√πe]/.test(src)) return null;
  let pos = 0;
  const peek = () => src[pos];
  const fail = () => {
    throw new Error('parse');
  };

  function primary(): number {
    const ch = peek();
    if (ch === '(') {
      pos += 1;
      const value = sum();
      if (peek() !== ')') fail();
      pos += 1;
      return value;
    }
    if (ch === '√') {
      pos += 1;
      return Math.sqrt(unary());
    }
    if (ch === 'π') {
      pos += 1;
      return Math.PI;
    }
    if (ch === 'e') {
      pos += 1;
      return Math.E;
    }
    const match = /^(\d+(?:[.,]\d+)?|[.,]\d+)/.exec(src.slice(pos));
    if (!match) fail();
    pos += match![0].length;
    return Number(match![0].replace(',', '.'));
  }
  function power(): number {
    const base = primary();
    if (peek() !== '^') return base;
    pos += 1;
    return base ** unary();
  }
  function unary(): number {
    if (peek() === '-') {
      pos += 1;
      return -unary();
    }
    if (peek() === '+') {
      pos += 1;
      return unary();
    }
    return power();
  }
  function product(): number {
    let value = unary();
    for (;;) {
      const ch = peek();
      if (ch === '*' || ch === '/') {
        pos += 1;
        const right = unary();
        value = ch === '*' ? value * right : value / right;
      } else if (ch === '(' || ch === '√' || ch === 'π' || ch === 'e' || (ch !== undefined && /[\d.,]/.test(ch))) {
        value *= power();
      } else {
        return value;
      }
    }
  }
  function sum(): number {
    let value = product();
    while (peek() === '+' || peek() === '-') {
      const op = src[pos];
      pos += 1;
      const right = product();
      value = op === '+' ? value + right : value - right;
    }
    return value;
  }

  try {
    const value = sum();
    return pos === src.length && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export function answersEquivalent(submitted: string, expected: string): boolean {
  const submittedNumber = parseSimpleNumber(submitted);
  const expectedNumber = parseSimpleNumber(expected);
  if (submittedNumber !== null && expectedNumber !== null) {
    const scale = Math.max(1, Math.abs(submittedNumber), Math.abs(expectedNumber));
    return Math.abs(submittedNumber - expectedNumber) <= Number.EPSILON * 16 * scale;
  }
  if (normalizeTextAnswer(submitted) === normalizeTextAnswer(expected)) return true;

  const submittedCore = mathCore(submitted);
  const expectedCore = mathCore(expected);
  if (!/[\d√π]/.test(expectedCore) || !submittedCore) return false;
  const submittedValue = evaluateMath(submittedCore);
  const expectedValue = evaluateMath(expectedCore);
  if (submittedValue !== null && expectedValue !== null) {
    const scale = Math.max(1, Math.abs(submittedValue), Math.abs(expectedValue));
    return Math.abs(submittedValue - expectedValue) <= 1e-9 * scale;
  }
  return submittedCore === expectedCore;
}

export function matchesAcceptedAnswer(submitted: string, acceptedAnswers: unknown): boolean {
  if (!Array.isArray(acceptedAnswers) || !submitted.trim()) return false;
  return acceptedAnswers.some((expected) => typeof expected === 'string' && answersEquivalent(submitted, expected));
}

/**
 * One question's worth of credit, computed from the service-role question row
 * only. `submitted` is raw client input: an 'A'-'D' string for a multiple
 * choice question, `{ text }` or `{ subParts: { [subPartId]: text } }` for an
 * open one. Anything else scores zero rather than throwing.
 */
export interface GradableQuestionRow {
  is_open_question: boolean;
  open_answer_type: string | null;
  sub_parts: unknown;
  correct_option_id: string | null;
  authoring_context: unknown;
}

export interface AnswerCredit {
  answered: boolean;
  /** 0..1. A sub-part question earns the points-weighted fraction it got right. */
  ratio: number;
}

const OPTION_IDS = new Set(['A', 'B', 'C', 'D']);

function submittedText(submitted: unknown): string {
  if (typeof submitted === 'string') return submitted.trim();
  if (submitted && typeof submitted === 'object' && typeof (submitted as { text?: unknown }).text === 'string') {
    return ((submitted as { text: string }).text).trim();
  }
  return '';
}

function submittedSubParts(submitted: unknown): Record<string, string> {
  const raw = submitted && typeof submitted === 'object' ? (submitted as { subParts?: unknown }).subParts : null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const answers: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'string' && value.trim()) answers[key] = value.trim();
  }
  return answers;
}

function subPartWeight(part: { points?: unknown }): number | null {
  const points = Number(part.points);
  return Number.isFinite(points) && points > 0 ? points : null;
}

export function gradeSubmittedAnswer(question: GradableQuestionRow, submitted: unknown): AnswerCredit {
  if (!question.is_open_question) {
    const selected = typeof submitted === 'string' && OPTION_IDS.has(submitted) ? submitted : null;
    return { answered: selected !== null, ratio: selected !== null && selected === question.correct_option_id ? 1 : 0 };
  }

  const parts = Array.isArray(question.sub_parts)
    ? (question.sub_parts as { id?: unknown; correctAnswers?: unknown; points?: unknown }[]).filter(
        (part) => part && typeof part === 'object' && typeof part.id === 'string'
      )
    : [];

  if (question.open_answer_type === 'subparts' && parts.length > 0) {
    const answers = submittedSubParts(submitted);
    // Mixed weighting would silently rescale the authored marks, so per-part
    // points are used only when every part carries them.
    const weighted = parts.every((part) => subPartWeight(part) !== null);
    let available = 0;
    let earned = 0;
    let answered = false;
    for (const part of parts) {
      const weight = weighted ? subPartWeight(part)! : 1;
      available += weight;
      const text = answers[part.id as string] ?? '';
      if (text) answered = true;
      if (text && matchesAcceptedAnswer(text, part.correctAnswers)) earned += weight;
    }
    return { answered, ratio: available > 0 ? earned / available : 0 };
  }

  const text = submittedText(submitted);
  const acceptedAnswers =
    question.authoring_context && typeof question.authoring_context === 'object' && !Array.isArray(question.authoring_context)
      ? (question.authoring_context as { acceptedAnswers?: unknown }).acceptedAnswers
      : undefined;
  return { answered: Boolean(text), ratio: matchesAcceptedAnswer(text, acceptedAnswers) ? 1 : 0 };
}
