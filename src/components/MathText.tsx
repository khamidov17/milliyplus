import React, { useMemo } from 'react';
import katex from 'katex';

/**
 * The bank's "LaTeX" is source-extracted, not authored-for-KaTeX: several
 * macro names are used bare, without the leading backslash real LaTeX needs
 * (verified live — "15sqrt{3/5}...", "veca(m; m+1; 2)", "angleA = 105^0",
 * "BC = sqrt(2 + sqrt3)"). Fed straight to KaTeX, a bare macro name renders
 * as plain italic letters (e.g. "angle" spelled out) instead of the symbol
 * it means, which looks worse than plain text and reads as an untranslated
 * English word. This backslash-escapes each one before rendering.
 * Subscripts/superscripts (`H_2O`, `m^3`) are already valid KaTeX as-is and
 * need no fixup.
 */
function normalizeLatex(expression: string): string {
  return expression
    // OCR/extraction artifact: a literal "/" came out as the spelled-out
    // word "backslash" (verified live — "2backslash3" meaning "2/3").
    .replace(/backslash/g, '/')
    // "root3(x)" / "root4 x" -> n-th root, same bare-macro pattern as sqrt.
    .replace(/(?<![a-zA-Z\\])root(\d+)\(([^()]*)\)/g, '\\sqrt[$1]{$2}')
    .replace(/(?<![a-zA-Z\\])root(\d+)\s+([a-zA-Z0-9]+)/g, '\\sqrt[$1]{$2}')
    .replace(/(?<![a-zA-Z\\])sqrt\{([^{}]*)\}/g, '\\sqrt{$1}')
    .replace(/(?<![a-zA-Z\\])sqrt\(([^()]*)\)/g, '\\sqrt{$1}')
    .replace(/(?<![a-zA-Z\\])sqrt(\d+)/g, '\\sqrt{$1}')
    .replace(/(?<![a-zA-Z\\])vec\{([^{}]*)\}/g, '\\vec{$1}')
    .replace(/(?<![a-zA-Z\\])vec([a-zA-Z])/g, '\\vec{$1}')
    .replace(/(?<![a-zA-Z\\])angle(?=[A-Z])/g, '\\angle ')
    .replace(/(?<![a-zA-Z\\])angle(?![a-zA-Z])/g, '\\angle')
    // Trailing space after each — without it, a letter right after (e.g.
    // "sinxdx") merges into the backslash command name and KaTeX sees one
    // undefined control sequence "\sinxdx" instead of "\sin" + "xdx".
    .replace(/(?<![a-zA-Z\\])sin(?=[a-zA-Z0-9(])/g, '\\sin ')
    .replace(/(?<![a-zA-Z\\])cos(?=[a-zA-Z0-9(])/g, '\\cos ')
    .replace(/(?<![a-zA-Z\\])tan(?=[a-zA-Z0-9(])/g, '\\tan ')
    .replace(/(?<![a-zA-Z\\])log(?![a-zA-Z])/g, '\\log ')
    .replace(/(?<![a-zA-Z\\])int(?![a-zA-Z])/g, '\\int')
    .replace(/(?<![a-zA-Z\\])pi(?![a-zA-Z])/g, '\\pi')
    .replace(/(?<![a-zA-Z\\])(alpha|beta|theta|gamma|delta|omega|lambda|sigma|phi|mu|epsilon)(?![a-zA-Z])/g, '\\$1')
    // `X^(expr)` / `X_(expr)` with no braces (verified live —
    // "0,2^(-0,7)", "log _(1 /3) (x + 2)"): KaTeX's `^`/`_` only take the
    // single next character without braces, so this raised/dropped just
    // the "(" and left the rest sitting at normal size next to it. Wrapping
    // in braces (keeping the parens, matching printed-textbook style for
    // negative/decimal exponents and log bases) fixes the whole group.
    .replace(/\^\(([^()]*)\)/g, '^{($1)}')
    .replace(/_\s*\(([^()]*)\)/g, '_{($1)}');
}

/** A handful of source rows carry literal HTML-escaped entities in plain
 * text (verified live — "&lt; m &lt;" instead of "< m <", 45 rows affected)
 * rather than the real character. Decoded before anything else runs so
 * math-mode splitting/normalization sees the real symbols. */
function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** The `![](url)` target is free text a center teacher can author, unlike the
 * dedicated imageUrl field the server validates, so the scheme is allowlisted
 * before it reaches `<img src>`. Live bank check: all 141 inline images are
 * absolute https, so https alone is the allowlist — everything else
 * (`javascript:`, `data:`, `blob:`, protocol-relative, relative) is refused. */
function isAllowedImageUrl(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Renders a question/option string from the bank, handling four real data
 * quirks found live (never fabricated — every one was confirmed against
 * actual rows):
 *   1. Inline LaTeX wrapped in $$...$$ (~3100 questions) — rendered via
 *      KaTeX after normalizeLatex fixes the missing backslashes.
 *   2. HTML entities in plain text (~45 questions) — decoded.
 *   3. Markdown image syntax ![](url) embedded directly in the question
 *      text instead of the dedicated image field (~155 questions, all in
 *      mathematics/history/uzbekistan_history) — rendered as a real <img>,
 *      not shown as raw ![](...) text.
 *   4. <u>word</u> markup (English "choose the best alternative to replace
 *      the underlined word" questions, 35 rows — the original underline
 *      formatting was lost on import for every other such question; these
 *      35 had it manually restored) — rendered as a real underline.
 */
export const MathText: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  const parts = useMemo(() => {
    const decoded = decodeHtmlEntities(text);
    const segments = decoded.split(/(\$\$[^$]+\$\$|!\[[^\]]*\]\([^)]+\)|<u>[^<]*<\/u>)/g);
    return segments
      .map((segment, key) => {
        if (segment.startsWith('$$') && segment.endsWith('$$') && segment.length > 4) {
          const expression = normalizeLatex(segment.slice(2, -2));
          try {
            const html = katex.renderToString(expression, { throwOnError: false, displayMode: false });
            return <span key={key} dangerouslySetInnerHTML={{ __html: html }} />;
          } catch {
            return <span key={key}>{segment}</span>;
          }
        }
        const imageMatch = segment.match(/^!\[[^\]]*\]\(([^)]+)\)$/);
        if (imageMatch) {
          const src = imageMatch[1].trim();
          if (!isAllowedImageUrl(src)) {
            return (
              <span
                key={key}
                className="my-2 block rounded-xl border border-dashed border-gray-300 px-3 py-2 text-xs font-semibold text-gray-500 dark:border-gray-700 dark:text-gray-400"
              >
                Rasm ko‘rsatilmadi: manzil https bilan boshlanmagan.
              </span>
            );
          }
          return (
            <img
              key={key}
              src={src}
              alt=""
              className="block max-w-full rounded-xl border border-gray-200 dark:border-gray-800 my-2"
              loading="lazy"
            />
          );
        }
        const underlineMatch = segment.match(/^<u>([^<]*)<\/u>$/);
        if (underlineMatch) {
          return <u key={key}>{underlineMatch[1]}</u>;
        }
        return segment ? <React.Fragment key={key}>{segment}</React.Fragment> : null;
      })
      .filter(Boolean);
  }, [text]);

  return <span className={className}>{parts}</span>;
};
