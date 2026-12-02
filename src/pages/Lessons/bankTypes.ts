import type { MasteryLevel, SubjectId } from "../../types";

/**
 * Optional data for the question-bank screens that the API does not serve yet.
 * Every field is optional: when it is absent the matching design element is
 * simply not rendered.
 */

/** "Tavsiya etilgan keyingi qadam": the topic the student should practise next. Names are looked up from the curriculum. */
export interface BankRecommendation {
  topicId: string;
}

/** Server-computed unit progress. Overrides the client figure (strong + mastered topics / all topics). */
export interface UnitProgress {
  /** 0-100. */
  percent: number;
}

/** A "mavzu" inside a unit: a named group of topics ("ko'nikma"). */
export interface TopicGroup {
  id: string;
  name: string;
  /** In display order. Ids missing from the unit are ignored; unit topics missing from every group are listed after the groups. */
  topicIds: string[];
}

export interface LessonsPageProps {
  recommendation?: BankRecommendation | null;
  /** Keyed by unit id. */
  unitProgress?: Record<string, UnitProgress>;
  /** Keyed by unit id. */
  topicGroups?: Record<string, TopicGroup[]>;
  /** "O'z to'plamingni yig'" header button. */
  onBuildCustomSet?: () => void;
  /** "Bo'lim testi" button inside a unit. */
  onStartUnitTest?: (args: { subjectId: SubjectId; unitId: string }) => void;
  /** "Mavzu testi" link on a topic-group card. */
  onStartGroupTest?: (args: { subjectId: SubjectId; unitId: string; groupId: string }) => void;
  /** Short note per topic id, shown as "Qisqa eslatma" in the skill window. */
  topicNotes?: Record<string, string>;
  /** Questions per skill-window session ("10 ta savol"). */
  skillSessionLength?: number;
}

/** Extra skill-window data (TopicLessonModal and the PracticeSetup start window). */
export interface SkillWindowExtras {
  /** "Qisqa eslatma": plain text, rendered as a text child. */
  shortNote?: string;
  /** Questions in one session ("10 ta savol"). */
  sessionLength?: number;
}

/** Optional per-topic mastery for PracticeSetup, keyed by topic id. */
export type TopicMasteryLevels = Record<string, MasteryLevel>;
