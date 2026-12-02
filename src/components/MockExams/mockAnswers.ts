import { MockAnswerValue, MockOpenAnswer } from '../../types';

export function isOpenAnswer(value: MockAnswerValue | undefined): value is MockOpenAnswer {
  return Boolean(value) && typeof value === 'object';
}

export function openAnswerText(value: MockAnswerValue | undefined): string {
  return isOpenAnswer(value) ? value.text ?? '' : '';
}

export function subPartAnswer(value: MockAnswerValue | undefined, subPartId: string): string {
  return isOpenAnswer(value) ? value.subParts?.[subPartId] ?? '' : '';
}

export function selectedOptionId(value: MockAnswerValue | undefined): 'A' | 'B' | 'C' | 'D' | null {
  return typeof value === 'string' ? value : null;
}

export function hasMockAnswer(value: MockAnswerValue | undefined): boolean {
  if (typeof value === 'string') return true;
  if (!isOpenAnswer(value)) return false;
  if (value.text?.trim()) return true;
  return Object.values(value.subParts ?? {}).some((text) => text.trim());
}
