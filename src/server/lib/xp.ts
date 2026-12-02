/**
 * XP formula for any completed question set (practice session or mock
 * exam): a full-marks run is worth more per question than a merely-good
 * run, to reward actually getting everything right rather than just
 * answering a lot of questions.
 *
 *   - 100% correct: 2.5 XP per correct answer
 *   - anything less: 2 XP per correct answer
 *
 * e.g. 20/20 correct -> 50 XP, 19/20 correct -> 38 XP.
 */
export function calculateXp(correctCount: number, totalCount: number): number {
  if (totalCount <= 0 || correctCount <= 0) return 0;
  const isPerfect = correctCount === totalCount;
  return Math.round(correctCount * (isPerfect ? 2.5 : 2));
}
