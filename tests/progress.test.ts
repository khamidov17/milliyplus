import assert from 'node:assert/strict';
import {
  accuracyTrend, certificateGrade, certificateGradeStep, currentStreak, lastSevenDays, longestStreak,
  masteryDirection, masteryLevelOf, mockUnlockBlocker, sequentialMockNumber, weeklyTime, preparationProgress, daysUntil,
  progressDay, PROGRESS_TIME_ZONE,
} from '../src/server/lib/progress';
import { questionHint } from '../src/server/lib/hints';

assert.equal(certificateGrade(70), 'A+'); assert.equal(certificateGrade(69), 'A'); assert.equal(certificateGrade(60), 'B+');
assert.equal(certificateGrade(55), 'B'); assert.equal(certificateGrade(50), 'C+'); assert.equal(certificateGrade(46), 'C');
assert.equal(certificateGrade(45), null); assert.equal(certificateGradeStep('A+'), 6); assert.equal(certificateGradeStep(null), 0);

assert.equal(currentStreak(9, '2026-09-24', '2026-09-25'), 9);
assert.equal(currentStreak(9, '2026-09-23', '2026-09-25'), 0);
assert.equal(longestStreak(['2026-09-01', '2026-09-02', '2026-09-03', '2026-09-05', '2026-09-06']), 3);
const days = lastSevenDays(new Set(['2026-09-24']), '2026-09-25');
assert.equal(days.length, 7); assert.equal(days[6].state, 'pending'); assert.equal(days[5].state, 'done'); assert.equal(days[0].state, 'missed');
assert.equal(days[6].weekday, 4); // 2026-09-25 is a Friday

const week = weeklyTime([{ at: '2026-09-21T10:00:00Z', seconds: 60 }, { at: '2026-09-20T10:00:00Z', seconds: 999 }], '2026-09-25');
assert.equal(week[0].date, '2026-09-21'); assert.equal(week[0].seconds, 60); assert.equal(week.reduce((s, d) => s + d.seconds, 0), 60);
assert.equal(week[6].isFuture, true);

const trend = accuracyTrend([
  { at: '2026-09-25T08:00:00Z', correct: 3, total: 4 },
  { at: '2026-08-10T08:00:00Z', correct: 1, total: 2 },
], '2026-09-25');
assert.equal(trend.points.length, 30); assert.equal(trend.accuracy, 75); assert.equal(trend.previousAccuracy, 50); assert.equal(trend.change, 25);
assert.equal(trend.points[0].accuracy, null);

assert.equal(masteryLevelOf({ attempted: 3, correct: 3 }), 'started');
assert.equal(masteryLevelOf({ attempted: 10, correct: 9 }), 'mastered');
assert.equal(masteryDirection('started', 'weak'), 'same');
assert.equal(masteryDirection('untouched', 'started'), 'up');
assert.equal(masteryDirection('mastered', 'strong'), 'down');

assert.equal(sequentialMockNumber({ id: 'mock_math_12', center_id: null, subject_id: 'mathematics' }), 12);
assert.equal(sequentialMockNumber({ id: 'mock_math_12', center_id: 'x', subject_id: 'mathematics' }), null);
assert.equal(sequentialMockNumber({ id: 'custom_1', center_id: null, subject_id: 'mathematics' }), null);
const series = [{ id: 'mock_math_1', number: 1 }, { id: 'mock_math_2', number: 2 }, { id: 'mock_math_3', number: 3 }];
assert.equal(mockUnlockBlocker('mock_math_1', series, new Set()), null);
assert.equal(mockUnlockBlocker('mock_math_2', series, new Set()), 'mock_math_1');
assert.equal(mockUnlockBlocker('mock_math_2', series, new Set(['mock_math_1'])), null);
assert.equal(mockUnlockBlocker('mock_math_3', series, new Set(['mock_math_1'])), 'mock_math_2');

assert.equal(daysUntil('2026-11-14', '2026-09-25'), 50);
assert.equal(preparationProgress('2026-09-01', '2026-09-11', '2026-09-06'), 0.5);
assert.equal(preparationProgress('2026-09-01', null, '2026-09-06'), null);

const base = { correct_option_id: 'B', options: [{ id: 'A', text: '12' }, { id: 'B', text: 'x = 7' }], is_open_question: false, sub_parts: null, authoring_context: null };
assert.deepEqual(questionHint({ ...base, formula_hint: 'a² + b² = c²', explanation: null }), { hint: 'a² + b² = c²', source: 'formula_hint' });
assert.equal(questionHint({ ...base, formula_hint: null, explanation: 'Tenglamani soddalashtiring: x = 7 bo‘ladi.' }).hint, null);
assert.equal(questionHint({ ...base, formula_hint: null, explanation: "To'g'ri javob B, chunki..." }).hint, null);
assert.equal(questionHint({ ...base, formula_hint: null, explanation: 'Avval ikkala tomonni 2 ga bo‘ling. Keyin x ni toping.' }).hint, 'Avval ikkala tomonni 2 ga bo‘ling.');
assert.equal(questionHint({ ...base, is_open_question: true, correct_option_id: null, authoring_context: { acceptedAnswers: ['2 ga'] }, formula_hint: null, explanation: 'Avval ikkala tomonni 2 ga bo‘ling.' }).hint, null);

// Per-day logic runs on Tashkent calendar days (UTC+5), not UTC.
assert.equal(PROGRESS_TIME_ZONE, 'Asia/Tashkent');
assert.equal(progressDay('2026-09-25T18:30:00Z'), '2026-09-25'); // 23:30 Tashkent: still the 25th
assert.equal(progressDay('2026-09-25T18:59:59Z'), '2026-09-25');
assert.equal(progressDay('2026-09-25T19:00:00Z'), '2026-09-26'); // Tashkent midnight
assert.equal(progressDay('2026-09-24T21:00:00Z'), '2026-09-25'); // 02:00 Tashkent on the 25th, UTC still the 24th
assert.equal(progressDay(new Date('2026-12-31T19:30:00Z')), '2027-01-01');
// 02:00 Tashkent activity lands in today's weekday bucket, not yesterday's.
const lateWeek = weeklyTime([{ at: '2026-09-24T21:00:00Z', seconds: 120 }, { at: '2026-09-25T18:30:00Z', seconds: 30 }], '2026-09-25');
assert.equal(lateWeek.find((d) => d.isToday)!.seconds, 150);
assert.equal(lateWeek.find((d) => d.date === '2026-09-24')!.seconds, 0);
// The Sunday 23:00-UTC answer is Monday in Tashkent: first day of the week.
const mondayWeek = weeklyTime([{ at: '2026-09-20T20:00:00Z', seconds: 45 }], '2026-09-21');
assert.equal(mondayWeek[0].date, '2026-09-21'); assert.equal(mondayWeek[0].seconds, 45);
const lateTrend = accuracyTrend([{ at: '2026-09-24T21:00:00Z', correct: 1, total: 1 }], '2026-09-25');
assert.equal(lateTrend.points[29].date, '2026-09-25'); assert.equal(lateTrend.points[29].accuracy, 100);
assert.equal(lateTrend.points[28].accuracy, null);
// A last_active_date one calendar ahead (DB already on Tashkent days) is still live.
assert.equal(currentStreak(4, '2026-09-26', '2026-09-25'), 4);

console.log('PASS: progress + hint rules');
