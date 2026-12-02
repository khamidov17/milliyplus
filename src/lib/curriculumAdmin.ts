/**
 * Client half of /api/superadmin/curriculum/* (src/server/routes/b2b.ts:4795+).
 *
 * Every limit here is a copy of a server constant, kept so the editor can
 * refuse a 51,000-character lesson before the request rather than after it.
 * The server remains the authority — `curriculumErrorMessage` translates what
 * it sends back, and nothing in this file is treated as a substitute for it.
 */
import { ApiError, api } from "./api";
import type { SubjectId } from "../types";

export const CURRICULUM_LIMITS = {
  nameMax: 200,
  descriptionMax: 5000,
  explanationMax: 50_000,
  reorderMax: 1000,
  sortOrderMin: 0,
  sortOrderMax: 100_000,
} as const;

export const TOPIC_ID_RE = /^[a-z0-9_]{3,120}$/;

export const CURRICULUM_DRAFT_PREFIX = "ms_curriculum_draft:";

export const curriculumDraftKey = (topicId: string) => `${CURRICULUM_DRAFT_PREFIX}${topicId}`;

type DraftStorage = Pick<Storage, "key" | "length" | "removeItem">;

/** Unpublished lesson text must not outlive the session that wrote it on a
 * shared browser — the editor keeps a draft across crashes and failed saves,
 * so only logout purges every topic's draft. */
export function clearCurriculumDrafts(storage: DraftStorage = localStorage): void {
  for (let index = storage.length - 1; index >= 0; index -= 1) {
    const key = storage.key(index);
    if (key?.startsWith(CURRICULUM_DRAFT_PREFIX)) storage.removeItem(key);
  }
}

/**
 * GET /api/curriculum invents this unit for topics whose unit_id is null. It
 * has no row behind it, so it can never be renamed, reordered or deleted —
 * but its topics are ordinary rows and can be filed into a real unit.
 */
export const SYNTHETIC_UNIT_ID = "unassigned";

export interface AuthoredUnit {
  id: string;
  subjectId: SubjectId;
  name: string;
  description: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuthoredTopic {
  id: string;
  subjectId: SubjectId;
  unitId: string | null;
  name: string;
  description: string;
  iconName: string | null;
  sortOrder: number;
  explanation: string;
  explanationUpdatedAt: string | null;
}

// ---------------------------------------------------------------------------
// Pre-flight validation. Each returns an Uzbek message, or null when valid.
// ---------------------------------------------------------------------------

export function validateName(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "Nom bo‘sh bo‘lishi mumkin emas.";
  if (trimmed.length > CURRICULUM_LIMITS.nameMax) {
    return `Nom ${CURRICULUM_LIMITS.nameMax} belgidan oshmasligi kerak (hozir ${trimmed.length}).`;
  }
  return null;
}

export function validateDescription(value: string): string | null {
  if (value.length > CURRICULUM_LIMITS.descriptionMax) {
    return `Tavsif ${CURRICULUM_LIMITS.descriptionMax} belgidan oshmasligi kerak (hozir ${value.length}).`;
  }
  return null;
}

export function validateExplanation(value: string): string | null {
  if (value.length > CURRICULUM_LIMITS.explanationMax) {
    return `Dars matni ${CURRICULUM_LIMITS.explanationMax.toLocaleString("uz-UZ")} belgidan oshmasligi kerak (hozir ${value.length.toLocaleString("uz-UZ")}).`;
  }
  return null;
}

export function validateSortOrder(raw: string): string | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < CURRICULUM_LIMITS.sortOrderMin || n > CURRICULUM_LIMITS.sortOrderMax) {
    return `Tartib raqami ${CURRICULUM_LIMITS.sortOrderMin}–${CURRICULUM_LIMITS.sortOrderMax} oralig‘idagi butun son bo‘lishi kerak.`;
  }
  return null;
}

export function validateTopicId(value: string, subjectId: SubjectId): string | null {
  const id = value.trim();
  if (!id) return "ID bo‘sh bo‘lishi mumkin emas.";
  if (!TOPIC_ID_RE.test(id)) {
    return "ID faqat kichik lotin harflari, raqamlar va pastki chiziqdan iborat bo‘lishi va 3–120 belgi bo‘lishi kerak.";
  }
  if (!id.startsWith(`${subjectId}_`)) return `ID «${subjectId}_» bilan boshlanishi kerak.`;
  return null;
}

/** A starting point for a new topic id — the admin may edit it freely. */
export function suggestTopicId(subjectId: SubjectId, name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[‘’']/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `${subjectId}_${slug}`.slice(0, 120);
}

// ---------------------------------------------------------------------------
// Server error codes -> what the admin should read.
// ---------------------------------------------------------------------------

const MESSAGES: Record<string, string> = {
  invalid_subject_id: "Fan noto‘g‘ri tanlangan.",
  invalid_name: `Nom bo‘sh bo‘lmasligi va ${CURRICULUM_LIMITS.nameMax} belgidan oshmasligi kerak.`,
  invalid_description: `Tavsif ${CURRICULUM_LIMITS.descriptionMax} belgidan oshmasligi kerak.`,
  invalid_explanation: `Dars matni ${CURRICULUM_LIMITS.explanationMax.toLocaleString("uz-UZ")} belgidan oshmasligi kerak.`,
  invalid_sort_order: `Tartib raqami ${CURRICULUM_LIMITS.sortOrderMin}–${CURRICULUM_LIMITS.sortOrderMax} oralig‘ida bo‘lishi kerak.`,
  invalid_topic_id: "Mavzu ID formati noto‘g‘ri yoki fan prefiksiga mos emas.",
  invalid_unit_id: "Bo‘lim noto‘g‘ri tanlangan.",
  invalid_unit_ids: `Bo‘limlar ro‘yxati bo‘sh bo‘lmasligi, takrorlanmasligi va ${CURRICULUM_LIMITS.reorderMax} tadan oshmasligi kerak.`,
  invalid_topic_ids: `Mavzular ro‘yxati bo‘sh bo‘lmasligi, takrorlanmasligi va ${CURRICULUM_LIMITS.reorderMax} tadan oshmasligi kerak.`,
  subject_id_immutable: "Mavzuning fanini o‘zgartirib bo‘lmaydi — bu ma’lumot ko‘chirish ishi.",
  no_updates: "Hech qanday o‘zgarish kiritilmadi.",
  forbidden: "Bu amal uchun superadmin huquqi kerak.",
  missing_token: "Sessiya tugagan. Qaytadan kiring.",
  invalid_or_expired_token: "Sessiya tugagan. Qaytadan kiring.",
  unit_not_found: "Bo‘lim topilmadi — u o‘chirilgan bo‘lishi mumkin. Ro‘yxatni yangilang.",
  topic_not_found: "Mavzu topilmadi — u o‘chirilgan bo‘lishi mumkin. Ro‘yxatni yangilang.",
  unit_name_taken: "Bu fanda shu nomli bo‘lim allaqachon mavjud.",
  topic_id_taken: "Bu ID band. Boshqa ID tanlang.",
  unit_subject_mismatch: "Bo‘lim boshqa fanga tegishli. Ro‘yxatni yangilang.",
  topic_unit_mismatch: "Ro‘yxat eskirgan — mavzular endi bu bo‘limda emas. Ro‘yxatni yangilang.",
  rate_limited: "Juda ko‘p so‘rov yuborildi. Bir daqiqadan so‘ng qayta urinib ko‘ring.",
  not_available_in_b2c: "Bu yo‘nalish bu o‘rnatmada yopiq.",
};

export function curriculumErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    const known = MESSAGES[err.code];
    if (known) return known;
    if (err.status === 500) {
      return "Serverda xatolik. Agar bu birinchi yozuv bo‘lsa, curriculum migratsiyalari hali qo‘llanilmagan bo‘lishi mumkin.";
    }
    return `Kutilmagan xatolik (${err.status}).`;
  }
  return "Tarmoq xatosi. Ulanishni tekshirib, qayta urinib ko‘ring.";
}

// ---------------------------------------------------------------------------
// Requests.
// ---------------------------------------------------------------------------

const BASE = "/api/superadmin/curriculum";

export const curriculumApi = {
  createUnit: (body: { subjectId: SubjectId; name: string; description?: string; sortOrder?: number }) =>
    api.post<AuthoredUnit>(`${BASE}/units`, body),

  updateUnit: (unitId: string, body: { name?: string; description?: string; sortOrder?: number }) =>
    api.patch<AuthoredUnit>(`${BASE}/units/${encodeURIComponent(unitId)}`, body),

  deleteUnit: (unitId: string) =>
    api.delete<{ id: string; unfiledTopicIds: string[] }>(`${BASE}/units/${encodeURIComponent(unitId)}`),

  reorderUnits: (subjectId: SubjectId, unitIds: string[]) =>
    api.post<{ subjectId: SubjectId; unitIds: string[] }>(`${BASE}/units/reorder`, { subjectId, unitIds }),

  createTopic: (body: {
    subjectId: SubjectId;
    id: string;
    name: string;
    description?: string;
    unitId?: string | null;
    sortOrder?: number;
    iconName?: string;
    explanation?: string;
  }) => api.post<AuthoredTopic>(`${BASE}/topics`, body),

  updateTopic: (
    topicId: string,
    body: {
      name?: string;
      description?: string;
      unitId?: string | null;
      sortOrder?: number;
      iconName?: string;
      explanation?: string;
    },
  ) => api.patch<AuthoredTopic>(`${BASE}/topics/${encodeURIComponent(topicId)}`, body),

  reorderTopics: (unitId: string | null, topicIds: string[]) =>
    api.post<{ unitId: string | null; topicIds: string[] }>(`${BASE}/topics/reorder`, { unitId, topicIds }),
};
