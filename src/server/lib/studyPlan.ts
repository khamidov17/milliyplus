import { GoogleGenAI, Type } from '@google/genai';

export interface WeakTopicInput {
  topicId: string;
  topicName: string;
  subjectName: string;
  attempted: number;
  correct: number;
  accuracy: number;
}

export interface StudyPlanResult {
  overallSummary: string;
  topics: { topicId: string; suggestion: string }[];
}

/**
 * Same model/config pattern as scripts/import-akam-questions.ts's difficulty
 * classifier — structured JSON output via responseSchema so the response
 * never needs freeform parsing, and no silent fallback on failure: a failed
 * call throws so the route can serve the previous cached plan instead of
 * overwriting it with something fake.
 */
export async function generateStudyPlan(weakTopics: WeakTopicInput[]): Promise<StudyPlanResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set — cannot generate a study plan.');
  }
  const ai = new GoogleGenAI({ apiKey });

  const topicLines = weakTopics
    .map(
      (t, i) =>
        `${i}. [${t.subjectName}] ${t.topicName} — ${t.correct}/${t.attempted} correct (${t.accuracy}% accuracy)`
    )
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-3.6-flash',
    contents:
      "You are an exam-prep coach for a student preparing for Uzbekistan's National Certificate (DTM). " +
      "Below is this student's real weakest topics, ranked worst-first, based on their actual practice history. " +
      'Write: (1) a short (2-3 sentence) encouraging overall summary of their performance pattern across subjects, ' +
      'and (2) for each listed topic, one concrete, actionable suggestion (max ~20 words — e.g. "Review quadratic ' +
      'formula derivation, then redo 10 mixed-difficulty questions on this topic"). Be specific to the topic name, not generic.\n\n' +
      `${topicLines}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          overallSummary: { type: Type.STRING },
          topics: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                i: { type: Type.NUMBER },
                suggestion: { type: Type.STRING },
              },
              required: ['i', 'suggestion'],
            },
          },
        },
        required: ['overallSummary', 'topics'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}') as {
    overallSummary?: string;
    topics?: { i: number; suggestion: string }[];
  };
  if (!parsed.overallSummary || !Array.isArray(parsed.topics)) {
    throw new Error('Gemini returned an unexpected study-plan shape.');
  }

  const topics = parsed.topics
    .filter((t) => weakTopics[t.i])
    .map((t) => ({ topicId: weakTopics[t.i].topicId, suggestion: t.suggestion }));

  return { overallSummary: parsed.overallSummary, topics };
}
