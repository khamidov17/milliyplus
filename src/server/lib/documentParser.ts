import mammoth from 'mammoth';
import { readFile } from 'fs/promises';

export interface ExtractedQuestion {
  text: string;
  options?: { id: 'A' | 'B' | 'C' | 'D'; text: string }[];
  correctOptionId?: 'A' | 'B' | 'C' | 'D';
}

export async function parsePDF(filePath: string): Promise<string> {
  try {
    // Use pdf-text-extract which is designed for Node.js
    const { default: extract } = await import('pdf-text-extract');

    return new Promise((resolve, reject) => {
      extract(filePath, (err: { message?: string } | null, pages: string[]) => {
        if (err) {
          reject(new Error(`PDF extraction failed: ${err.message}`));
        } else {
          const text = pages.join('\n');
          resolve(text);
        }
      });
    });
  } catch (err: unknown) {
    console.error('PDF parsing error:', err);
    throw new Error(`PDF parsing failed: ${(err as { message?: string }).message || 'Unknown error'}. Ensure the PDF is valid and properly formatted.`);
  }
}

export async function parseDocx(filePath: string): Promise<string> {
  const fileBuffer = await readFile(filePath);
  const result = await mammoth.extractRawText({ buffer: fileBuffer });
  return result.value;
}

export async function parseDocument(filePath: string, mimeType: string, originalFilename?: string): Promise<string> {
  const filename = originalFilename?.toLowerCase() || '';

  if (filename.endsWith('.pdf') || mimeType === 'application/pdf') {
    return parsePDF(filePath);
  } else if (
    filename.endsWith('.docx') ||
    filename.endsWith('.doc') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType === 'application/msword'
  ) {
    return parseDocx(filePath);
  }
  throw new Error('Unsupported file type. Use PDF or Word documents.');
}

export function extractQuestionsFromText(text: string): ExtractedQuestion[] {
  const questions: ExtractedQuestion[] = [];
  const lines = text.split('\n').filter(l => l.trim());

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();

    if (!line) {
      i++;
      continue;
    }

    const questionMatch = line.match(/^(\d+\.?\s+)?(.+?)(?:\n|$)/);
    if (!questionMatch) {
      i++;
      continue;
    }

    const questionText = questionMatch[2].trim();
    if (questionText.length < 5) {
      i++;
      continue;
    }

    const options: { id: 'A' | 'B' | 'C' | 'D'; text: string }[] = [];
    i++;

    while (i < lines.length && options.length < 4) {
      const optLine = lines[i].trim();
      const optMatch = optLine.match(/^([A-D])[.):\s]+(.+)/);
      if (optMatch) {
        options.push({
          id: optMatch[1] as 'A' | 'B' | 'C' | 'D',
          text: optMatch[2].trim()
        });
        i++;
      } else {
        break;
      }
    }

    if (options.length >= 2) {
      questions.push({
        text: questionText,
        options,
        correctOptionId: options[0]?.id
      });
    }
  }

  return questions;
}
