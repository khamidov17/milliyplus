/**
 * Client half of /api/superadmin/curriculum/imported-questions/*
 * (src/server/routes/b2b.ts). Mounted under the curriculum prefix because that
 * is the only superadmin path a b2c deployment does not 404.
 */
import { api } from "../../lib/api";

const BASE = "/api/superadmin/curriculum/imported-questions";

export type ReviewState = "pending" | "approved" | "rejected";

export interface ImportedOption {
  id: string;
  text: string;
}

export interface ImportedSubPart {
  label: string;
  prompt: string;
  points?: number | null;
  hasImage?: boolean;
}

export interface ImportedQuestion {
  id: string;
  sourceFile: string;
  mockNumber: number;
  questionNumber: number;
  sourcePage: number | null;
  questionText: string;
  options: ImportedOption[] | null;
  subParts: ImportedSubPart[] | null;
  points: number | null;
  isOpenQuestion: boolean;
  topicId: string | null;
  answerStatus: "pending" | "keyed" | "rejected";
  correctOptionId: string | null;
  promotedQuestionId: string | null;
  imageUrl: string | null;
  imageAssets: { file: string; page: number | null }[];
  needsImage: boolean;
  reviewState: ReviewState;
  reviewNote: string;
  repaired: boolean;
  repairNote: string | null;
  imageNote: string | null;
  groupId: string | null;
}

export interface ImportedPaper {
  sourceFile: string;
  mockNumber: number;
  total: number;
  approved: number;
  rejected: number;
  pending: number;
  withImage: number;
}

export interface ImportedPapersResponse {
  items: ImportedPaper[];
  totals: { total: number; approved: number; rejected: number; pending: number };
}

export const assetUrl = (file: string) => `${BASE}/assets/${encodeURIComponent(file)}`;

export const fetchPapers = () => api.get<ImportedPapersResponse>(`${BASE}/papers`);

export const fetchPaper = (sourceFile: string) =>
  api.get<{ sourceFile: string; mockNumber: number; items: ImportedQuestion[] }>(
    `${BASE}?sourceFile=${encodeURIComponent(sourceFile)}`,
  );

export const patchQuestion = (
  id: string,
  patch: {
    reviewState?: ReviewState;
    reviewNote?: string;
    questionText?: string;
    options?: ImportedOption[];
    points?: number;
  },
) => api.patch<ImportedQuestion>(`${BASE}/${id}`, patch);

export const setQuestionImage = (id: string, filename: string | null) =>
  api.post<ImportedQuestion>(`${BASE}/${id}/image`, { filename });

export function importedErrorMessage(code: string): string {
  switch (code) {
    case "candidate_file_unavailable":
      return "Rasm fayli bu serverda topilmadi (PNG'lar repozitoriyga kiritilmagan).";
    case "asset_not_a_candidate":
      return "Bu rasm shu savolning nomzodlari ro‘yxatida yo‘q.";
    case "rate_limited":
      return "Juda ko‘p so‘rov yuborildi. Bir daqiqadan so‘ng qayta urinib ko‘ring.";
    case "invalid_question_text":
      return "Savol matni bo‘sh bo‘lishi mumkin emas.";
    case "invalid_options":
      return "Variantlar noto‘g‘ri: har biri A-F harfi va bo‘sh bo‘lmagan matn bo‘lishi kerak.";
    case "invalid_points":
      return "Ball 0 dan katta va 100 dan kichik bo‘lishi kerak.";
    case "no_updates":
      return "O‘zgarish kiritilmadi.";
    default:
      return "Amalni bajarib bo‘lmadi. Qayta urinib ko‘ring.";
  }
}
