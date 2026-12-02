import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Static source assertions, not a rendering test — there is no component test
 * runner in this repo. They guarantee only what can be read off the source of
 * two files: that the student-facing lesson body is still a JSX text child
 * (which React escapes) and not routed into an HTML sink, and that the one
 * dangerouslySetInnerHTML in the client still lives where the audit found it.
 * They do NOT prove the rendered DOM is safe, do not cover any other file, and
 * do not check the server. A rename or a move of either file makes this test
 * fail loudly rather than pass silently — that is intentional.
 */
const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(`../src/${relative}`, import.meta.url)), 'utf8');

const lessonModal = read('pages/Lessons/TopicLessonModal.tsx');

assert.match(
  lessonModal,
  /<article className="whitespace-pre-wrap[^"]*">\s*\{explanation\}\s*<\/article>/,
  'TopicLessonModal must render the lesson explanation as a plain JSX text child.',
);
assert.doesNotMatch(
  lessonModal,
  /dangerouslySetInnerHTML/,
  'TopicLessonModal must never use an HTML sink: explanation is superadmin-authored, 50 KB, read by every student.',
);
assert.doesNotMatch(
  lessonModal,
  /\bMathText\b|\bmarkdown\b/i,
  'TopicLessonModal must not route the lesson body through MathText or a markdown renderer — both are HTML sinks.',
);

const mathText = read('components/MathText.tsx');
assert.equal(
  (mathText.match(/dangerouslySetInnerHTML/g) ?? []).length,
  1,
  'MathText should hold exactly one HTML sink (KaTeX output); a second one needs its own review.',
);
assert.match(
  mathText,
  /new URL\(url\)\.protocol === 'https:'/,
  'MathText must keep the https-only allowlist on markdown image URLs.',
);

console.log('PASS: 5 static client-sink assertions (source text only; not a rendering test).');
