import { GoogleGenAI, Type } from '@google/genai';

const MAX_EXTRACTED_QUESTIONS = 60;

export async function extractTextFromFile(buffer: Buffer, mimetype: string): Promise<string> {
  if (mimetype === 'application/pdf') {
    const pdfParse = (await import('pdf-parse')).default;
    const result = await pdfParse(buffer);
    return result.text;
  }
  if (
    mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimetype === 'application/msword'
  ) {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }
  throw new Error(`Unsupported file type: ${mimetype}. Upload a PDF or Word (.docx) file.`);
}

export interface ExtractedQuestion {
  questionText: string;
  options: { id: 'A' | 'B' | 'C' | 'D'; text: string }[];
  correctOptionId: 'A' | 'B' | 'C' | 'D';
  explanation: string;
}

/**
 * Same model/structured-output/never-fake-on-failure discipline as
 * scripts/import-akam-questions.ts's difficulty classifier and
 * lib/studyPlan.ts — a failed extraction throws (no partial/fabricated
 * question set gets inserted as real homework content).
 */
export async function extractQuestionsFromText(text: string, subjectName: string): Promise<ExtractedQuestion[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set — cannot extract questions from this file.');
  }
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('No readable text found in this file.');
  }

  const ai = new GoogleGenAI({ apiKey });

  const response = await ai.models.generateContent({
    model: 'gemini-3.6-flash',
    contents:
      `Extract every multiple-choice exam question from the following ${subjectName} test document. ` +
      'For each question, return the full question text, its options (labeled A/B/C/D), which option is correct, ' +
      `and a short explanation of the correct answer. Skip anything that is not a real question (headers, instructions, page numbers). Extract at most ${MAX_EXTRACTED_QUESTIONS} questions.\n\n` +
      `DOCUMENT:\n${trimmed.slice(0, 60_000)}`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            questionText: { type: Type.STRING },
            options: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  text: { type: Type.STRING },
                },
                required: ['id', 'text'],
              },
            },
            correctOptionId: { type: Type.STRING },
            explanation: { type: Type.STRING },
          },
          required: ['questionText', 'options', 'correctOptionId', 'explanation'],
        },
      },
    },
  });

  const parsed = JSON.parse(response.text || '[]') as ExtractedQuestion[];
  const valid = parsed.filter(
    (q) =>
      q.questionText?.trim() &&
      Array.isArray(q.options) &&
      q.options.length >= 2 &&
      ['A', 'B', 'C', 'D'].includes(q.correctOptionId) &&
      q.options.some((o) => o.id === q.correctOptionId)
  );

  if (valid.length === 0) {
    throw new Error('No valid questions could be extracted from this file.');
  }

  return valid;
}
