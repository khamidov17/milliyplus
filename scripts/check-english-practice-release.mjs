import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFile(resolve(root, path), 'utf8');

const [practiceView, mapper, router, trialClient, studentRoutes] = await Promise.all([
  read('src/components/Practice/PracticeSessionView.tsx'),
  read('src/server/lib/mappers.ts'),
  read('src/features/subjects/english/EnglishSubjectRouter.tsx'),
  read('src/features/subjects/english/EnglishFiveMinuteTrial.tsx'),
  read('src/server/routes/student.ts'),
]);

const expectations = [
  [
    practiceView.includes('/audio-url?practiceSessionId=') && practiceView.includes('encodeURIComponent(practiceSessionId)'),
    'signed listening URL is not bound to the owned practice session',
  ],
  [practiceView.includes('practice-open-drafts:'), 'open writing drafts recover after refresh'],
  [practiceView.includes('meetsWritingWordBounds'), 'writing word limits control submission'],
  [practiceView.includes("activePracticeSession.subjectId !== 'english'"), 'English open tasks never use the multiple-choice-only Course Challenge flow'],
  [practiceView.includes('Baholash mezonlari'), 'authored writing rubric is rendered'],
  [mapper.includes('rubric: row.authoring_context.rubric'), 'student session payload retains the safe writing rubric'],
  [!router.includes('Mosquitoes') && !router.includes('Hedonic'), 'legacy hard-coded English paper is absent'],
  [trialClient.includes("'/api/public/english-trial/start'") && trialClient.includes("'/api/public/english-trial/claim'"), 'five-minute trial does not use its bounded server endpoints'],
  [trialClient.includes('localStorage') && trialClient.includes('loginRequiredAt'), 'trial answers/deadline do not survive a reload'],
  [studentRoutes.includes("'/public/english-trial/start'") && studentRoutes.includes("'/public/english-trial/claim'"), 'server trial routes are absent'],
  [studentRoutes.includes('correctOptionId: _correctOptionId') && studentRoutes.includes('trial_still_active'), 'trial leaks answer key or does not enforce its signed five-minute gate'],
];

const failed = expectations.filter(([passed]) => !passed).map(([, message]) => message);
if (failed.length) {
  throw new Error(`English practice release checks failed:\n- ${failed.join('\n- ')}`);
}

console.log(`English practice release checks passed (${expectations.length}).`);
