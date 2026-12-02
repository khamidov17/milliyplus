export const MOCK_SESSION_DRAFT_PREFIX = 'milliy-mock-session:';

export function mockSessionDraftKey(userId: string, mockId: string): string {
  return `${MOCK_SESSION_DRAFT_PREFIX}${userId}:${mockId}`;
}

type DraftStorage = Pick<Storage, 'key' | 'length' | 'removeItem'>;

export function clearMockSessionDrafts(storage: DraftStorage = sessionStorage): void {
  for (let index = storage.length - 1; index >= 0; index -= 1) {
    const key = storage.key(index);
    if (key?.startsWith(MOCK_SESSION_DRAFT_PREFIX)) storage.removeItem(key);
  }
}
