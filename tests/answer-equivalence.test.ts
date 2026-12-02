import { answersEquivalent as eq } from '../src/server/lib/answerEquivalence';
const yes: [string, string][] = [
  ['8','a+b = 8'],['196','S_ABC = 196'],['4','4 ta'],['4','4 ta ildizga ega'],['24','24 m'],['45','45°'],['25,6','128/5 = 25,6'],['128/5','128/5 = 25,6'],
  ['2sqrt3','2√3'],['2√3','2√3'],['2*sqrt(3)','2√3'],['16pi/3','16π/3'],['16π/3','16pi/3'],['20/3','6 2/3'],['6 2/3','20/3'],['-5pi/12','-5π/12'],
  ['2(sqrt3-1)','2(√3 − 1)'],['2sqrt3-2','2(√3 − 1)'],['e^2-1','e²-1'],['2sqrt17','√(64+4)=2√17'],['8/15','|8/(1-16)|=8/15'],['y=2x+1','y = 2x + 1'],
  ['2x+1','y = 2x + 1'],['√455/4','√455/4'],['sqrt(4-2sqrt2)','√(4-2√2)'],['7π^3/8','7π³/8'],['10','CG = 14-x = 10'],['0.5','1/2'],['Kislorod','kislorod'],
];
const no: [string, string][] = [
  ['9','8'],['2√2','2√3'],['62/3','6 2/3'],['y=2x-1','y = 2x + 1'],['-3','3'],['','4'],['4','y = 4x − 6; y = 2 − 4x'],['5','25'],['16','16π'],['apple','apples'],
];
let bad = 0;
for (const [a, b] of yes) if (!eq(a, b)) { bad++; console.log('SHOULD MATCH', a, '|', b); }
for (const [a, b] of no) if (eq(a, b)) { bad++; console.log('SHOULD NOT', a, '|', b); }
if (bad) { console.error(`FAIL: ${bad} answer-equivalence case(s)`); process.exit(1); }
console.log(`PASS: ${yes.length + no.length} answer-equivalence cases`);
