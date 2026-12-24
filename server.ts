import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { PDFParse } from 'pdf-parse';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { initializeApp as initializeAdminApp, getApps as getAdminApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { dedupeQuestionsByText, splitIntoBatchSizes } from './src/utils/quizBatch';

if (!getAdminApps().length) {
  initializeAdminApp({
    projectId: firebaseConfig.projectId,
  });
}
const adminAuth = getAdminAuth();

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

interface AuthedRequest extends Request {
  uid?: string;
}

async function resolveCallerIdentity(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      req.uid = decoded.uid;
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }
  }

  // Allow isolated demo workspace scope only when explicitly requested via demo header
  const demoId = req.headers['x-demo-workspace'];
  if (typeof demoId === 'string' && SAFE_ID_REGEX.test(demoId) && demoId.startsWith('demo_')) {
    req.uid = demoId;
    return next();
  }

  return res.status(401).json({ error: 'Authentication required.' });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB limit
  },
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === 'application/pdf' ||
      file.originalname.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      return cb(new Error('Only PDF files (.pdf) are supported.'));
    }
    cb(null, true);
  },
});

function sanitizeUserFolder(uid: string): string {
  const safe = uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  const dir = path.join(UPLOADS_ROOT, safe);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function formatAiErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  try {
    const jsonStart = raw.indexOf('{');
    if (jsonStart !== -1) {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (parsed.error?.message) {
        if (parsed.error.code === 503 || parsed.error.status === 'UNAVAILABLE') {
          return 'AI model is temporarily experiencing high demand. Please click Retry in a moment.';
        }
        if (parsed.error.code === 429) {
          return 'AI rate limit reached briefly. Please wait a few seconds and retry.';
        }
        return parsed.error.message;
      }
    }
  } catch {
    // Fall back to sanitized message
  }
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(raw)) {
    return 'AI model is temporarily experiencing high demand. Please click Retry in a moment.';
  }
  if (/429|RESOURCE_EXHAUSTED|rate limit/i.test(raw)) {
    return 'AI rate limit reached briefly. Please wait a few seconds and retry.';
  }
  return raw || 'AI service is temporarily unavailable. Please retry.';
}

function isTransientAiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /\b(429|502|503|504)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|ECONNRESET|ETIMEDOUT/i.test(
    msg,
  );
}

async function callGeminiWithRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt === maxRetries || !isTransientAiError(err)) {
        throw err;
      }
      const delayMs = 350 * (attempt + 1) + Math.floor(Math.random() * 150);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastErr;
}

async function runInPool<T>(
  tasks: Array<() => Promise<T>>,
  concurrency = 5,
): Promise<PromiseSettledResult<T>[]> {
  const results: PromiseSettledResult<T>[] = new Array(tasks.length);
  let nextIdx = 0;

  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
    while (nextIdx < tasks.length) {
      const idx = nextIdx++;
      try {
        const value = await tasks[idx]();
        results[idx] = { status: 'fulfilled', value };
      } catch (reason) {
        results[idx] = { status: 'rejected', reason };
      }
    }
  });

  await Promise.all(workers);
  return results;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'synapticore-api' });
  });

  // Upload and extract text from a PDF study material
  app.post(
    '/api/materials/upload',
    resolveCallerIdentity,
    (req, res, next) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          return res.status(400).json({
            error: err instanceof Error ? err.message : 'File upload failed.',
          });
        }
        next();
      });
    },
    async (req: AuthedRequest, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: 'Please select a PDF file to upload.' });
        }
        if (!req.uid) {
          return res.status(401).json({ error: 'Unauthorized.' });
        }

        const headerBytes = req.file.buffer.subarray(0, 5).toString('ascii');
        if (!headerBytes.startsWith('%PDF-')) {
          return res.status(400).json({
            error: 'Uploaded file is not a valid PDF document.',
          });
        }

        const parser = new PDFParse({ data: req.file.buffer });
        const parsed = await parser.getText();
        await parser.destroy();
        const rawText = (parsed.text || '').replace(/\s+/g, ' ').trim();
        const pageCount = parsed.total || 1;

        if (rawText.length < 30) {
          return res.status(422).json({
            error:
              'Could not extract readable text from this PDF. Please upload a text-based PDF rather than a scanned image.',
          });
        }

        const fileId = `mat_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        const userDir = sanitizeUserFolder(req.uid);
        fs.writeFileSync(path.join(userDir, `${fileId}.pdf`), req.file.buffer);
        fs.writeFileSync(path.join(userDir, `${fileId}.txt`), rawText, 'utf8');

        return res.json({
          serverFileId: fileId,
          fileName: req.file.originalname,
          fileSizeBytes: req.file.size,
          pageCount,
          extractedTextPreview: rawText.slice(0, 3500),
          totalExtractedChars: rawText.length,
        });
      } catch (err) {
        console.error('PDF upload error:', err);
        return res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to process PDF document.',
        });
      }
    },
  );

  // Download an uploaded PDF securely (owner-verified)
  app.get(
    '/api/materials/:fileId/download',
    resolveCallerIdentity,
    (req: AuthedRequest, res: Response) => {
      const fileId = String(req.params.fileId || '');
      if (!SAFE_ID_REGEX.test(fileId) || !req.uid) {
        return res.status(400).json({ error: 'Invalid file identifier.' });
      }
      const userDir = sanitizeUserFolder(req.uid);
      const pdfPath = path.join(userDir, `${fileId}.pdf`);
      if (!fs.existsSync(pdfPath)) {
        return res.status(404).json({ error: 'PDF file not found on server.' });
      }
      const downloadName =
        typeof req.query.name === 'string' && req.query.name.trim()
          ? path.basename(req.query.name.trim())
          : `${fileId}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${downloadName.replace(/"/g, '')}"`,
      );
      return res.sendFile(pdfPath);
    },
  );

  // Delete stored PDF artifacts
  app.delete(
    '/api/materials/:fileId',
    resolveCallerIdentity,
    (req: AuthedRequest, res: Response) => {
      const fileId = String(req.params.fileId || '');
      if (!SAFE_ID_REGEX.test(fileId) || !req.uid) {
        return res.status(400).json({ error: 'Invalid file identifier.' });
      }
      const userDir = sanitizeUserFolder(req.uid);
      for (const ext of ['.pdf', '.txt']) {
        const target = path.join(userDir, `${fileId}${ext}`);
        if (fs.existsSync(target)) {
          fs.unlinkSync(target);
        }
      }
      return res.json({ deleted: true });
    },
  );

  // Generate AI-powered multiple choice quiz grounded in study material
  app.post(
    '/api/quizzes/generate',
    resolveCallerIdentity,
    async (req: AuthedRequest, res: Response) => {
      try {
        if (!process.env.GEMINI_API_KEY) {
          return res.status(503).json({
            error:
              'AI quiz generation service is not configured. Please ensure GEMINI_API_KEY is available in the server environment and retry.',
          });
        }

        const {
          serverFileId,
          extractedText,
          materialTitle,
          subjectName,
          difficulty = 'mixed',
          questionCount = 5,
        } = req.body as {
          serverFileId?: string;
          extractedText?: string;
          materialTitle?: string;
          subjectName?: string;
          difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
          questionCount?: number;
        };

        const count = Math.min(15, Math.max(3, Number(questionCount) || 5));

        let sourceContent = (extractedText || '').trim();
        if (serverFileId && SAFE_ID_REGEX.test(serverFileId) && req.uid) {
          const userDir = sanitizeUserFolder(req.uid);
          const txtPath = path.join(userDir, `${serverFileId}.txt`);
          if (fs.existsSync(txtPath)) {
            sourceContent = fs.readFileSync(txtPath, 'utf8');
          }
        }

        if (sourceContent.length < 40) {
          return res.status(400).json({
            error:
              'Insufficient study material content to generate grounded questions. Please select a material with readable text.',
          });
        }

        const trimmedContext = sourceContent.slice(0, 12000);
        const batchSizes = splitIntoBatchSizes(count, 6);
        const batchLenses = [
          'Core concepts, definitions, and direct mechanisms',
          'Applied problem-solving, comparisons, and reasoning',
          'Subtle distinctions, edge cases, and multi-concept synthesis',
        ];

        const batchResults = await runInPool(
          batchSizes.map((batchCount, batchIdx) => async () => {
            const lens = batchLenses[batchIdx % batchLenses.length];
            const prompt = `Generate exactly ${batchCount} distinct multiple-choice quiz questions strictly grounded in the study material below.

Material Title: ${materialTitle || 'Study Material'}
Subject: ${subjectName || 'General'}
Requested Difficulty: ${difficulty}
Batch Focus (${batchIdx + 1}/${batchSizes.length}): ${lens}

Rules:
1. Every question MUST be directly answerable from the provided study material text.
2. Provide exactly 4 clear, concise options per question.
3. correctIndex must be an integer 0, 1, 2, or 3 matching the correct option.
4. Keep explanation concise (1-2 sentences, under 30 words).
5. Tag difficulty as "easy", "medium", or "hard"${difficulty !== 'mixed' ? ` (all ${difficulty})` : ' (mix easy, medium, and hard)'}, plus a short relatedTopic.

STUDY MATERIAL CONTENT:
${trimmedContext}`;

            const response = await callGeminiWithRetry(() =>
              ai.models.generateContent({
                model: 'gemini-3.1-flash-lite',
                contents: prompt,
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                  systemInstruction:
                    'You are a fast, precise academic assessment architect. Output strictly valid compact JSON matching the requested schema with crisp questions and concise 1-2 sentence explanations.',
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      questions: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            questionText: { type: Type.STRING },
                            options: {
                              type: Type.ARRAY,
                              items: { type: Type.STRING },
                            },
                            correctIndex: { type: Type.INTEGER },
                            explanation: { type: Type.STRING },
                            difficulty: { type: Type.STRING },
                            relatedTopic: { type: Type.STRING },
                          },
                          required: [
                            'questionText',
                            'options',
                            'correctIndex',
                            'explanation',
                            'difficulty',
                            'relatedTopic',
                          ],
                        },
                      },
                    },
                    required: ['questions'],
                  },
                },
              }),
            );

            const rawJson = (response.text || '').trim();
            if (!rawJson) {
              throw new Error('AI model returned an empty response while generating quiz questions.');
            }

            const parsed = JSON.parse(rawJson) as {
              questions?: Array<{
                questionText?: string;
                options?: string[];
                correctIndex?: number;
                explanation?: string;
                difficulty?: string;
                relatedTopic?: string;
              }>;
            };
            return Array.isArray(parsed.questions) ? parsed.questions : [];
          }),
          4,
        );

        const fulfilledQuestions = batchResults.flatMap((r) =>
          r.status === 'fulfilled' ? r.value : [],
        );
        if (fulfilledQuestions.length === 0) {
          const firstErr = batchResults.find((r) => r.status === 'rejected');
          if (firstErr && firstErr.status === 'rejected') {
            throw firstErr.reason;
          }
        }

        const validatedRaw = fulfilledQuestions
          .filter((q) => {
            if (!q || typeof q.questionText !== 'string' || !q.questionText.trim()) {
              return false;
            }
            if (!Array.isArray(q.options) || q.options.length !== 4) {
              return false;
            }
            if (q.options.some((opt) => typeof opt !== 'string' || !opt.trim())) {
              return false;
            }
            if (
              typeof q.correctIndex !== 'number' ||
              !Number.isInteger(q.correctIndex) ||
              q.correctIndex < 0 ||
              q.correctIndex > 3
            ) {
              return false;
            }
            if (typeof q.explanation !== 'string' || !q.explanation.trim()) {
              return false;
            }
            return true;
          })
          .map((q, idx) => {
            const normDiff =
              q.difficulty === 'easy' || q.difficulty === 'medium' || q.difficulty === 'hard'
                ? q.difficulty
                : difficulty === 'mixed'
                  ? 'medium'
                  : difficulty;
            return {
              id: `qq_${Date.now()}_${idx}`,
              questionText: q.questionText!.trim(),
              options: [
                q.options![0].trim(),
                q.options![1].trim(),
                q.options![2].trim(),
                q.options![3].trim(),
              ] as [string, string, string, string],
              correctIndex: q.correctIndex!,
              explanation: q.explanation!.trim(),
              difficulty: normDiff,
              relatedTopic: (q.relatedTopic || subjectName || 'Core Concept').trim(),
            };
          });

        const validated = dedupeQuestionsByText(validatedRaw).slice(0, count);

        if (validated.length === 0) {
          return res.status(502).json({
            error:
              'AI model response failed question validation. Please retry generating the quiz.',
          });
        }

        return res.json({ questions: validated });
      } catch (err) {
        console.error('AI quiz generation error:', err);
        return res.status(502).json({
          error: formatAiErrorMessage(err),
        });
      }
    },
  );

  // Personalized AI study recommendations based strictly on student records
  app.post(
    '/api/planner/recommendations',
    resolveCallerIdentity,
    async (req: AuthedRequest, res: Response) => {
      try {
        if (!process.env.GEMINI_API_KEY) {
          return res.status(503).json({
            error: 'AI recommendation service is unavailable (missing GEMINI_API_KEY).',
          });
        }

        const { summary } = req.body as { summary?: unknown };
        if (!summary) {
          return res.status(400).json({ error: 'Student study summary is required.' });
        }

        const response = await callGeminiWithRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Analyze this student's actual study records and return 3 concise, actionable study recommendations grounded strictly in the provided data (never invent missing scores or exams):
${JSON.stringify(summary)}`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              systemInstruction:
                'You are an academic study coach. Output JSON with 3 concrete, data-backed recommendations.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  recommendations: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        rationale: { type: Type.STRING },
                        actionStep: { type: Type.STRING },
                      },
                      required: ['title', 'rationale', 'actionStep'],
                    },
                  },
                },
                required: ['recommendations'],
              },
            },
          }),
        );

        const parsed = JSON.parse((response.text || '{}').trim()) as {
          recommendations?: Array<{
            title: string;
            rationale: string;
            actionStep: string;
          }>;
        };

        if (!Array.isArray(parsed.recommendations) || parsed.recommendations.length === 0) {
          return res.status(502).json({
            error: 'Could not generate recommendations right now. Please retry.',
          });
        }

        return res.json({ recommendations: parsed.recommendations.slice(0, 4) });
      } catch (err) {
        console.error('AI recommendations error:', err);
        return res.status(502).json({
          error: formatAiErrorMessage(err),
        });
      }
    },
  );

  // Extract authentic previous-year questions from a student-uploaded PYQ PDF
  app.post(
    '/api/pyq/extract-pdf',
    resolveCallerIdentity,
    (req, res, next) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          return res.status(400).json({
            error: err instanceof Error ? err.message : 'PDF upload failed.',
          });
        }
        next();
      });
    },
    async (req: AuthedRequest, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: 'Please select a PYQ PDF file to upload.' });
        }
        if (!req.uid) {
          return res.status(401).json({ error: 'Unauthorized.' });
        }
        if (!process.env.GEMINI_API_KEY) {
          return res.status(503).json({
            error:
              'AI PDF extraction service is not configured (missing GEMINI_API_KEY).',
          });
        }

        const headerBytes = req.file.buffer.subarray(0, 5).toString('ascii');
        if (!headerBytes.startsWith('%PDF-')) {
          return res.status(400).json({
            error: 'Uploaded file is not a valid PDF document.',
          });
        }

        const parser = new PDFParse({ data: req.file.buffer });
        const parsed = await parser.getText();
        await parser.destroy();
        const rawText = (parsed.text || '').replace(/\s+/g, ' ').trim();
        const pageCount = parsed.total || 1;

        if (rawText.length < 40) {
          return res.status(422).json({
            error:
              'Could not extract readable text from this PYQ PDF. Please upload a text-based PDF rather than a scanned image.',
          });
        }

        const bodyFields = req.body as {
          examName?: string;
          subjectName?: string;
          topicName?: string;
          examYear?: string;
        };

        const defaultExam = (bodyFields.examName || '').trim() || 'Uploaded Exam';
        const defaultSubject = (bodyFields.subjectName || '').trim() || 'General';
        const defaultTopic = (bodyFields.topicName || '').trim();
        const parsedTagYear = bodyFields.examYear ? Number(bodyFields.examYear) : NaN;
        const taggedYear =
          Number.isInteger(parsedTagYear) && parsedTagYear >= 1980 && parsedTagYear <= 2030
            ? parsedTagYear
            : null;

        const fileId = `pyq_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        const userDir = sanitizeUserFolder(req.uid);
        fs.writeFileSync(path.join(userDir, `${fileId}.pdf`), req.file.buffer);
        fs.writeFileSync(path.join(userDir, `${fileId}.txt`), rawText, 'utf8');

        const trimmedText = rawText.slice(0, 26000);
        const prompt = `Extract all multiple-choice questions (up to 35 questions) present in the uploaded Previous Year Question (PYQ) PDF text below.

User-provided paper tags (use as defaults only when a question does not explicitly specify its own):
- Default Examination: ${defaultExam}
- Default Subject: ${defaultSubject}
- Default Chapter/Topic: ${defaultTopic || 'Infer specific chapter/topic from each question'}
- Default Year (only if explicitly tagged by user): ${taggedYear ?? 'None provided'}

CRITICAL AUTHENTICITY RULES:
1. Preserve the original question wording, options, and correct answer faithfully from the PDF text. Do NOT invent new unrelated questions.
2. Provide exactly 4 options per question. Skip questions that do not have 4 identifiable options in the text.
3. For examYear: ONLY set examYear to a 4-digit year integer (1980–2030) if that year is explicitly printed in the PDF text next to the question/paper header OR provided in Default Year above. If no year is explicitly stated, set examYear to null. NEVER guess or invent a year.
4. Set correctIndex (0..3) accurately from any answer key in the PDF or standard domain verification, and provide a concise step-by-step explanation.
5. Tag difficulty as "easy", "medium", or "hard", and topicName as the specific chapter (e.g., "Calculus", "Electrostatics", "Organic Chemistry").

PDF TEXT:
${trimmedText}`;

        const response = await callGeminiWithRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              systemInstruction:
                'You are a meticulous exam paper parser. Extract authentic MCQs verbatim from the supplied PDF text without inventing missing exam years.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  questions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        questionText: { type: Type.STRING },
                        options: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        correctIndex: { type: Type.INTEGER },
                        explanation: { type: Type.STRING },
                        difficulty: { type: Type.STRING },
                        topicName: { type: Type.STRING },
                        examYear: { type: Type.INTEGER, nullable: true },
                      },
                      required: [
                        'questionText',
                        'options',
                        'correctIndex',
                        'explanation',
                        'difficulty',
                        'topicName',
                      ],
                    },
                  },
                },
                required: ['questions'],
              },
            },
          }),
        );

        const rawJson = (response.text || '').trim();
        if (!rawJson) {
          return res.status(502).json({
            error: 'AI extractor returned an empty response. Please retry uploading.',
          });
        }

        const extracted = JSON.parse(rawJson) as {
          questions?: Array<{
            questionText?: string;
            options?: string[];
            correctIndex?: number;
            explanation?: string;
            difficulty?: string;
            topicName?: string;
            examYear?: number | null;
          }>;
        };

        const rawQuestions = Array.isArray(extracted.questions) ? extracted.questions : [];
        const sourceLabel = `Uploaded PYQ PDF: ${req.file.originalname}`;

        const validated = rawQuestions
          .filter((q) => {
            if (!q || typeof q.questionText !== 'string' || !q.questionText.trim()) return false;
            if (!Array.isArray(q.options) || q.options.length !== 4) return false;
            if (q.options.some((o) => typeof o !== 'string' || !o.trim())) return false;
            if (
              typeof q.correctIndex !== 'number' ||
              !Number.isInteger(q.correctIndex) ||
              q.correctIndex < 0 ||
              q.correctIndex > 3
            ) {
              return false;
            }
            if (typeof q.explanation !== 'string' || !q.explanation.trim()) return false;
            return true;
          })
          .slice(0, 35)
          .map((q, idx) => {
            const normDiff =
              q.difficulty === 'easy' || q.difficulty === 'medium' || q.difficulty === 'hard'
                ? q.difficulty
                : 'medium';
            const rawYear =
              typeof q.examYear === 'number' &&
              Number.isInteger(q.examYear) &&
              q.examYear >= 1980 &&
              q.examYear <= 2030
                ? q.examYear
                : taggedYear;
            return {
              id: `pyqq_${Date.now()}_${idx}_${crypto.randomBytes(2).toString('hex')}`,
              examName: defaultExam,
              subjectName: defaultSubject,
              topicName: (q.topicName || defaultTopic || 'General').trim().slice(0, 140),
              examYear: rawYear ?? null,
              questionText: q.questionText!.trim().slice(0, 1900),
              options: [
                q.options![0].trim(),
                q.options![1].trim(),
                q.options![2].trim(),
                q.options![3].trim(),
              ] as [string, string, string, string],
              correctIndex: q.correctIndex!,
              explanation: q.explanation!.trim().slice(0, 2400),
              difficulty: normDiff,
              marks: 1,
              isAuthenticPyq: true,
              sourceLabel: sourceLabel.slice(0, 220),
            };
          });

        if (validated.length === 0) {
          return res.status(422).json({
            error:
              'No valid 4-option MCQs could be extracted from this PDF. Ensure the file contains readable MCQ questions.',
          });
        }

        return res.json({
          serverFileId: fileId,
          fileName: req.file.originalname,
          pageCount,
          examName: defaultExam,
          subjectName: defaultSubject,
          examYear: taggedYear,
          questions: validated,
        });
      } catch (err) {
        console.error('PYQ PDF extraction error:', err);
        return res.status(502).json({
          error: formatAiErrorMessage(err),
        });
      }
    },
  );

  // Generate AI-Generated Practice Questions ONLY to supplement missing authentic PYQ slots
  app.post(
    '/api/pyq/generate-practice',
    resolveCallerIdentity,
    async (req: AuthedRequest, res: Response) => {
      try {
        if (!process.env.GEMINI_API_KEY) {
          return res.status(503).json({
            error:
              'AI practice generation service is unavailable (missing GEMINI_API_KEY).',
          });
        }

        const {
          examName = 'Competitive Exam',
          subjectName = 'Mathematics',
          topicName = 'ALL',
          difficulty = 'mixed',
          count = 5,
          excludePrompts = [],
        } = req.body as {
          examName?: string;
          subjectName?: string;
          topicName?: string;
          difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
          count?: number;
          excludePrompts?: string[];
        };

        const targetCount = Math.min(50, Math.max(1, Number(count) || 5));
        const topicFocus =
          topicName && topicName !== 'ALL' ? topicName : `all major chapters of ${subjectName}`;

        const batchSizes = splitIntoBatchSizes(targetCount, 7);
        const batchAngles = [
          'Core definitions, standard formulas, and direct conceptual checks',
          'Numerical problem-solving and multi-step exam calculations',
          'Conceptual traps, boundary cases, and property comparisons',
          'Applied exam scenarios and mixed-concept problems',
          'High-yield speed-drill variants and rapid transformations',
          'Theorem applications and inverse reasoning',
          'Analytical reasoning and tricky distractor patterns',
          'Synthesis problems combining key sub-concepts',
        ];
        const excludeList = excludePrompts.slice(0, 10);

        const batchResults = await runInPool(
          batchSizes.map((batchCount, batchIdx) => async () => {
            const angle = batchAngles[batchIdx % batchAngles.length];
            const prompt = `Generate exactly ${batchCount} original exam-style multiple-choice practice questions calibrated to ${examName}.

Examination Target: ${examName}
Subject: ${subjectName}
Chapter/Topic Focus: ${topicFocus}
Difficulty: ${difficulty}
Batch Angle (${batchIdx + 1}/${batchSizes.length}): ${angle}
${excludeList.length > 0 ? `Avoid duplicating:\n- ${excludeList.join('\n- ')}` : ''}

Rules:
1. These are NEW AI-generated practice questions inspired by ${examName} exam patterns — do NOT pretend they came from a real past paper or include year tags.
2. Provide exactly 4 clear, distinct MCQ options per question.
3. correctIndex must be 0, 1, 2, or 3.
4. Keep explanation crisp and step-by-step (1-2 sentences, under 35 words).
5. Tag difficulty as "easy", "medium", or "hard"${difficulty !== 'mixed' ? ` (all ${difficulty})` : ' (balanced mix)'}, and set topicName to the specific chapter/topic tested.`;

            const response = await callGeminiWithRetry(() =>
              ai.models.generateContent({
                model: 'gemini-3.1-flash-lite',
                contents: prompt,
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                  systemInstruction:
                    'You are a fast, accurate competitive examination question writer. Output strictly valid compact JSON matching the requested schema with concise 1-2 sentence explanations. Never fabricate exam years.',
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      questions: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            questionText: { type: Type.STRING },
                            options: {
                              type: Type.ARRAY,
                              items: { type: Type.STRING },
                            },
                            correctIndex: { type: Type.INTEGER },
                            explanation: { type: Type.STRING },
                            difficulty: { type: Type.STRING },
                            topicName: { type: Type.STRING },
                          },
                          required: [
                            'questionText',
                            'options',
                            'correctIndex',
                            'explanation',
                            'difficulty',
                            'topicName',
                          ],
                        },
                      },
                    },
                    required: ['questions'],
                  },
                },
              }),
            );

            const rawJson = (response.text || '').trim();
            if (!rawJson) {
              throw new Error('AI model returned an empty response while generating practice questions.');
            }

            const parsed = JSON.parse(rawJson) as {
              questions?: Array<{
                questionText?: string;
                options?: string[];
                correctIndex?: number;
                explanation?: string;
                difficulty?: string;
                topicName?: string;
              }>;
            };
            return Array.isArray(parsed.questions) ? parsed.questions : [];
          }),
          5,
        );

        const rawList = batchResults.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
        if (rawList.length === 0) {
          const firstErr = batchResults.find((r) => r.status === 'rejected');
          if (firstErr && firstErr.status === 'rejected') {
            throw firstErr.reason;
          }
        }

        const validatedRaw = rawList
          .filter((q) => {
            if (!q || typeof q.questionText !== 'string' || !q.questionText.trim()) return false;
            if (!Array.isArray(q.options) || q.options.length !== 4) return false;
            if (q.options.some((o) => typeof o !== 'string' || !o.trim())) return false;
            if (
              typeof q.correctIndex !== 'number' ||
              !Number.isInteger(q.correctIndex) ||
              q.correctIndex < 0 ||
              q.correctIndex > 3
            ) {
              return false;
            }
            if (typeof q.explanation !== 'string' || !q.explanation.trim()) return false;
            return true;
          })
          .map((q, idx) => {
            const normDiff =
              q.difficulty === 'easy' || q.difficulty === 'medium' || q.difficulty === 'hard'
                ? q.difficulty
                : difficulty === 'mixed'
                  ? 'medium'
                  : difficulty;
            const resolvedTopic = (
              q.topicName ||
              (topicName && topicName !== 'ALL' ? topicName : subjectName)
            )
              .trim()
              .slice(0, 140);
            return {
              id: `ai_prac_${Date.now()}_${idx}_${crypto.randomBytes(2).toString('hex')}`,
              questionText: q.questionText!.trim(),
              options: [
                q.options![0].trim(),
                q.options![1].trim(),
                q.options![2].trim(),
                q.options![3].trim(),
              ] as [string, string, string, string],
              correctIndex: q.correctIndex!,
              explanation: q.explanation!.trim(),
              difficulty: normDiff,
              relatedTopic: resolvedTopic,
              topicName: resolvedTopic,
              examName,
              examYear: null,
              isAuthenticPyq: false,
              originLabel: 'AI-Generated Practice Question',
              sourceLabel: 'AI-Generated Practice Question (Gemini)',
              marks: 1,
            };
          });

        const validated = dedupeQuestionsByText(validatedRaw).slice(0, targetCount);

        if (validated.length === 0) {
          return res.status(502).json({
            error:
              'Generated practice questions failed validation. Please retry.',
          });
        }

        return res.json({ questions: validated });
      } catch (err) {
        console.error('AI PYQ practice generation error:', err);
        return res.status(502).json({
          error: formatAiErrorMessage(err),
        });
      }
    },
  );

  // Personalized PYQ weak-chapter analysis and revision recommendations
  app.post(
    '/api/pyq/recommendations',
    resolveCallerIdentity,
    async (req: AuthedRequest, res: Response) => {
      try {
        if (!process.env.GEMINI_API_KEY) {
          return res.status(503).json({
            error: 'AI recommendation service is unavailable (missing GEMINI_API_KEY).',
          });
        }

        const { summary } = req.body as { summary?: unknown };
        if (!summary) {
          return res.status(400).json({ error: 'Student PYQ performance summary is required.' });
        }

        const response = await callGeminiWithRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Analyze this student's actual PYQ and quiz performance records below and produce targeted weak-topic guidance, revision priorities, and recommended PYQ practice sets grounded strictly in their recorded attempts (never invent scores or missed chapters not supported by the data):
${JSON.stringify(summary)}`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              systemInstruction:
                'You are an academic exam coach. Return strictly valid JSON with concrete, data-backed weak-topic analysis and PYQ practice recommendations.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  coachSummary: { type: Type.STRING },
                  weakTopics: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  revisionTopics: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  recommendedPracticeSets: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        examName: { type: Type.STRING },
                        subjectName: { type: Type.STRING },
                        topicName: { type: Type.STRING },
                        reason: { type: Type.STRING },
                        targetQuestionCount: { type: Type.INTEGER },
                      },
                      required: [
                        'examName',
                        'subjectName',
                        'topicName',
                        'reason',
                        'targetQuestionCount',
                      ],
                    },
                  },
                },
                required: [
                  'coachSummary',
                  'weakTopics',
                  'revisionTopics',
                  'recommendedPracticeSets',
                ],
              },
            },
          }),
        );

        const parsed = JSON.parse((response.text || '{}').trim()) as {
          coachSummary?: string;
          weakTopics?: string[];
          revisionTopics?: string[];
          recommendedPracticeSets?: Array<{
            examName: string;
            subjectName: string;
            topicName: string;
            reason: string;
            targetQuestionCount: number;
          }>;
        };

        if (!parsed.coachSummary || !Array.isArray(parsed.recommendedPracticeSets)) {
          return res.status(502).json({
            error: 'Could not generate PYQ recommendations right now. Please retry.',
          });
        }

        return res.json({
          coachSummary: parsed.coachSummary,
          weakTopics: Array.isArray(parsed.weakTopics) ? parsed.weakTopics.slice(0, 6) : [],
          revisionTopics: Array.isArray(parsed.revisionTopics)
            ? parsed.revisionTopics.slice(0, 6)
            : [],
          recommendedPracticeSets: parsed.recommendedPracticeSets.slice(0, 4),
        });
      } catch (err) {
        console.error('PYQ AI recommendations error:', err);
        return res.status(502).json({
          error: formatAiErrorMessage(err),
        });
      }
    },
  );

  // Generate AI-powered active recall flashcards grounded in uploaded PDF study material
  app.post(
    '/api/flashcards/generate',
    resolveCallerIdentity,
    async (req: AuthedRequest, res: Response) => {
      try {
        if (!process.env.GEMINI_API_KEY) {
          return res.status(503).json({
            error:
              'AI flashcard generation service is not configured. Please ensure GEMINI_API_KEY is available in the server environment and retry.',
          });
        }

        const {
          serverFileId,
          extractedText,
          materialTitle,
          subjectName,
          cardCount = 10,
          focusMode = 'mixed',
        } = req.body as {
          serverFileId?: string;
          extractedText?: string;
          materialTitle?: string;
          subjectName?: string;
          cardCount?: number;
          focusMode?: 'mixed' | 'key_concepts' | 'definitions' | 'exam_traps';
        };

        const count = Math.min(20, Math.max(4, Number(cardCount) || 10));

        let sourceContent = (extractedText || '').trim();
        if (serverFileId && SAFE_ID_REGEX.test(serverFileId) && req.uid) {
          const userDir = sanitizeUserFolder(req.uid);
          const txtPath = path.join(userDir, `${serverFileId}.txt`);
          if (fs.existsSync(txtPath)) {
            sourceContent = fs.readFileSync(txtPath, 'utf8');
          }
        }

        if (sourceContent.length < 40) {
          return res.status(400).json({
            error:
              'Insufficient study material content to generate flashcards. Please select a material with readable text.',
          });
        }

        const trimmedContext = sourceContent.slice(0, 14000);
        const focusInstruction =
          focusMode === 'key_concepts'
            ? 'Prioritize core mechanisms, formulas, and cause-effect explanations.'
            : focusMode === 'definitions'
              ? 'Prioritize precise academic definitions, laws, and terminology.'
              : focusMode === 'exam_traps'
                ? 'Prioritize subtle distinctions, exceptions, and common exam misconceptions.'
                : 'Balance core concepts, formulas, terminology, and high-yield exam distinctions.';

        const batchSizes = splitIntoBatchSizes(count, 10);
        const batchAngles = [
          'Primary foundational concepts, formulas, and key definitions',
          'Applied distinctions, edge cases, comparisons, and deeper mechanisms',
        ];

        const batchResults = await runInPool(
          batchSizes.map((batchCount, batchIdx) => async () => {
            const angle = batchAngles[batchIdx % batchAngles.length];
            const prompt = `Generate exactly ${batchCount} distinct active-recall flashcards strictly grounded in the study material below.

Material Title: ${materialTitle || 'Study Material'}
Subject: ${subjectName || 'General'}
Focus Preference: ${focusInstruction}
Batch Angle (${batchIdx + 1}/${batchSizes.length}): ${angle}

Rules:
1. Every flashcard MUST be strictly grounded in the provided study material text.
2. "front": A sharp active-recall prompt or conceptual question (under 180 characters, no answer leakage).
3. "back": A crisp, accurate, self-contained answer (1-3 sentences, under 320 characters) using clean Unicode math notation (e.g. x², ≤, →) instead of LaTeX $ delimiters.
4. "hint": A brief memory nudge (under 120 characters) that helps recall without giving away the full answer.
5. "topicTag": Short 1-4 word chapter/concept label (under 60 characters).
6. "difficulty": Must be "easy", "medium", or "hard".

STUDY MATERIAL CONTENT:
${trimmedContext}`;

            const response = await callGeminiWithRetry(() =>
              ai.models.generateContent({
                model: 'gemini-3.1-flash-lite',
                contents: prompt,
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                  systemInstruction:
                    'You are an academic active-recall specialist. Output strictly valid compact JSON matching the schema with memorable front prompts and concise, accurate answers.',
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      cards: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            front: { type: Type.STRING },
                            back: { type: Type.STRING },
                            hint: { type: Type.STRING },
                            topicTag: { type: Type.STRING },
                            difficulty: { type: Type.STRING },
                          },
                          required: ['front', 'back', 'hint', 'topicTag', 'difficulty'],
                        },
                      },
                    },
                    required: ['cards'],
                  },
                },
              }),
            );

            const rawJson = (response.text || '').trim();
            if (!rawJson) {
              throw new Error('AI model returned an empty response while generating flashcards.');
            }
            const parsed = JSON.parse(rawJson) as {
              cards?: Array<{
                front?: string;
                back?: string;
                hint?: string;
                topicTag?: string;
                difficulty?: string;
              }>;
            };
            return Array.isArray(parsed.cards) ? parsed.cards : [];
          }),
          3,
        );

        const fulfilledCards = batchResults.flatMap((r) =>
          r.status === 'fulfilled' ? r.value : [],
        );
        if (fulfilledCards.length === 0) {
          const firstErr = batchResults.find((r) => r.status === 'rejected');
          if (firstErr && firstErr.status === 'rejected') {
            throw firstErr.reason;
          }
        }

        const seenFronts = new Set<string>();
        const validated: Array<{
          id: string;
          front: string;
          back: string;
          hint?: string;
          topicTag: string;
          difficulty: 'easy' | 'medium' | 'hard';
        }> = [];

        for (let i = 0; i < fulfilledCards.length; i += 1) {
          const card = fulfilledCards[i];
          if (
            !card ||
            typeof card.front !== 'string' ||
            !card.front.trim() ||
            typeof card.back !== 'string' ||
            !card.back.trim()
          ) {
            continue;
          }
          const normalizedFront = card.front.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ');
          if (seenFronts.has(normalizedFront)) continue;
          seenFronts.add(normalizedFront);

          const difficulty =
            card.difficulty === 'easy' || card.difficulty === 'medium' || card.difficulty === 'hard'
              ? card.difficulty
              : 'medium';

          validated.push({
            id: `fc_${Date.now()}_${validated.length}`,
            front: card.front.trim().slice(0, 400),
            back: card.back.trim().slice(0, 800),
            ...(typeof card.hint === 'string' && card.hint.trim()
              ? { hint: card.hint.trim().slice(0, 200) }
              : {}),
            topicTag: (card.topicTag || subjectName || 'Core Concept').trim().slice(0, 80),
            difficulty,
          });

          if (validated.length >= count) break;
        }

        if (validated.length === 0) {
          return res.status(502).json({
            error: 'AI model response did not yield valid flashcards. Please retry.',
          });
        }

        return res.json({ cards: validated });
      } catch (err) {
        console.error('AI flashcard generation error:', err);
        return res.status(502).json({
          error: formatAiErrorMessage(err),
        });
      }
    },
  );

  // Interactive AI Student Doubt-Solver Chatbot (streaming SSE via Gemini 4 Hydrogen)
  app.post(
    '/api/doubts/ask',
    resolveCallerIdentity,
    async (req: AuthedRequest, res: Response) => {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error:
            'AI Doubt Solver is temporarily unavailable (missing GEMINI_API_KEY in server environment).',
        });
      }

      const {
        message,
        history = [],
        subjectName,
        examName,
        contextLabel,
        materialServerFileId,
        materialTitle,
        materialPreviewText,
        imageAttachment,
        studentContext,
      } = req.body as {
        message?: string;
        history?: Array<{ role?: string; content?: string }>;
        subjectName?: string;
        examName?: string;
        contextLabel?: string;
        materialServerFileId?: string;
        materialTitle?: string;
        materialPreviewText?: string;
        imageAttachment?: { mimeType?: string; dataBase64?: string };
        studentContext?: { upcomingExams?: string[]; weakTopics?: string[] };
      };

      const cleanMessage = (message || '').trim();
      if (!cleanMessage && !imageAttachment?.dataBase64) {
        return res.status(400).json({ error: 'Please enter a doubt or attach a question image.' });
      }
      if (cleanMessage.length > 4000) {
        return res.status(400).json({ error: 'Question is too long (maximum 4,000 characters).' });
      }

      const allowedMimeTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
      let validImagePart: { inlineData: { mimeType: string; data: string } } | null = null;
      if (imageAttachment?.dataBase64) {
        const mimeType = (imageAttachment.mimeType || '').toLowerCase();
        if (!allowedMimeTypes.has(mimeType)) {
          return res.status(400).json({
            error: 'Unsupported image format. Please upload PNG, JPEG, or WebP.',
          });
        }
        const stripped = imageAttachment.dataBase64.replace(/^data:[^;]+;base64,/, '').trim();
        if (stripped.length > 6 * 1024 * 1024) {
          return res.status(400).json({
            error: 'Attached image is too large. Please upload an image under 4 MB.',
          });
        }
        validImagePart = {
          inlineData: {
            mimeType,
            data: stripped,
          },
        };
      }

      let groundedNotes = '';
      if (materialServerFileId && SAFE_ID_REGEX.test(materialServerFileId) && req.uid) {
        const userDir = sanitizeUserFolder(req.uid);
        const txtPath = path.join(userDir, `${materialServerFileId}.txt`);
        if (fs.existsSync(txtPath)) {
          groundedNotes = fs.readFileSync(txtPath, 'utf8').slice(0, 10000);
        }
      }
      if (!groundedNotes && typeof materialPreviewText === 'string' && materialPreviewText.trim()) {
        groundedNotes = materialPreviewText.trim().slice(0, 4000);
      }

      const sanitizedHistory = Array.isArray(history)
        ? history
            .filter(
              (h) =>
                h &&
                (h.role === 'user' || h.role === 'assistant') &&
                typeof h.content === 'string' &&
                h.content.trim().length > 0,
            )
            .slice(-10)
            .map((h) => ({
              role: h.role === 'assistant' ? ('model' as const) : ('user' as const),
              parts: [{ text: h.content!.trim().slice(0, 4000) }],
            }))
        : [];

      const contextLines: string[] = [];
      if (examName) contextLines.push(`Target Examination: ${examName.slice(0, 120)}`);
      if (subjectName) contextLines.push(`Subject Focus: ${subjectName.slice(0, 120)}`);
      if (contextLabel) contextLines.push(`Active Question / Context: ${contextLabel.slice(0, 240)}`);
      if (studentContext?.upcomingExams?.length) {
        contextLines.push(
          `Student Upcoming Exams: ${studentContext.upcomingExams.slice(0, 4).join(', ')}`,
        );
      }
      if (studentContext?.weakTopics?.length) {
        contextLines.push(
          `Detected Weak Chapters: ${studentContext.weakTopics.slice(0, 5).join(', ')}`,
        );
      }
      if (groundedNotes) {
        contextLines.push(
          `Referenced Study Material (${materialTitle || 'Student Notes'}):\n${groundedNotes}`,
        );
      }

      const systemInstruction = `You are SynaptiCore AI Doubt Solver — an encouraging, rigorous academic tutor for university and competitive exam students (KCET, JEE Main, JEE Advanced, NEET, GATE, COMEDK).

Guidelines:
1. Resolve doubts clearly and accurately right in the student's study flow.
2. Break explanations into logical, numbered steps when solving numericals, derivations, or code bugs, without skipping intermediate steps.
3. Highlight key formulas, definitions, or rules using **bold** text and wrap expressions/code in backticks or fenced code blocks where helpful. Write mathematical symbols cleanly using readable Unicode/inline notation (e.g., x², √x, O(log n), ≤, →, ∫) instead of raw $...$ or $$...$$ LaTeX dollar-sign delimiters.
4. When relevant, point out common exam traps or quick verification checks, and end with a crisp 1-sentence **Key Takeaway**.
5. If a study material excerpt is attached and the question asks specifically what the notes say, stay strictly faithful to those notes and mention if a detail is absent from them.
6. Never fabricate past-paper years or citations. Keep responses focused, well-structured, and easy to scan inside a study workspace.`;

      const promptWithContext =
        contextLines.length > 0
          ? `[Study Context]\n${contextLines.join('\n')}\n\n[Student Doubt]\n${cleanMessage || 'Please explain and solve the question shown in the attached image step-by-step.'}`
          : cleanMessage || 'Please explain and solve the question shown in the attached image step-by-step.';

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();
      res.write(': connected\n\n');

      let closed = false;
      res.on('close', () => {
        if (!res.writableFinished) {
          closed = true;
        }
      });

      const sendEvent = (payload: Record<string, unknown>) => {
        if (!closed && !res.writableEnded) {
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        }
      };

      try {
        const chat = ai.chats.create({
          model: 'gemini-3.1-flash-lite',
          history: sanitizedHistory,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            systemInstruction,
          },
        });

        const messagePayload = validImagePart
          ? [validImagePart, { text: promptWithContext }]
          : promptWithContext;

        const stream = await callGeminiWithRetry(() =>
          chat.sendMessageStream({
            message: messagePayload,
          }),
        );

        let emittedChars = 0;
        for await (const chunk of stream) {
          if (closed) break;
          const chunkText = chunk.text || '';
          if (chunkText) {
            emittedChars += chunkText.length;
            sendEvent({ text: chunkText });
          }
        }

        if (!closed) {
          if (emittedChars === 0) {
            sendEvent({
              error: 'AI Doubt Solver returned an empty response. Please retry your question.',
            });
          } else {
            sendEvent({ done: true });
          }
        }
      } catch (err) {
        console.error('AI doubt solver error:', err);
        sendEvent({ error: formatAiErrorMessage(err) });
      } finally {
        if (!res.writableEnded) {
          res.end();
        }
      }
    },
  );

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // HMR WebSockets are disabled in the hosted preview proxy; swap Vite 8's WebSocket
    // transport for an immediate connected no-op so transport.connect() marks it connected
    // without opening a WebSocket and import.meta.hot.send() never throws SendBeforeConnectError.
    app.use('/@vite/client', (req, res, next) => {
      delete req.headers['if-none-match'];
      req.headers['accept-encoding'] = 'identity';

      const originalWrite = res.write.bind(res);
      const originalEnd = res.end.bind(res);
      const chunks: Buffer[] = [];

      res.write = ((chunk: unknown, encodingOrCb?: unknown, cb?: unknown) => {
        if (chunk) {
          const enc = typeof encodingOrCb === 'string' ? (encodingOrCb as BufferEncoding) : 'utf8';
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), enc));
        }
        const callback = typeof encodingOrCb === 'function' ? encodingOrCb : cb;
        if (typeof callback === 'function') (callback as () => void)();
        return true;
      }) as typeof res.write;

      res.end = ((chunk?: unknown, encodingOrCb?: unknown, cb?: unknown) => {
        if (chunk && typeof chunk !== 'function') {
          const enc = typeof encodingOrCb === 'string' ? (encodingOrCb as BufferEncoding) : 'utf8';
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), enc));
        }
        const raw = Buffer.concat(chunks).toString('utf8');
        const patched = raw.replace(
          /let wsTransport = createWebSocketModuleRunnerTransport\(\{[\s\S]*?\}\);/,
          'let wsTransport = { async connect() {}, async disconnect() {}, send() {} };',
        );
        res.removeHeader('Content-Length');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.write = originalWrite;
        res.end = originalEnd;
        const callback =
          typeof chunk === 'function'
            ? chunk
            : typeof encodingOrCb === 'function'
              ? encodingOrCb
              : cb;
        return originalEnd(patched, 'utf8', callback as (() => void) | undefined);
      }) as typeof res.end;

      next();
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(3000, '0.0.0.0', () => {
    console.log('SynaptiCore server listening on http://0.0.0.0:3000');
  });
}

startServer().catch((err) => {
  console.error('Failed to start SynaptiCore server:', err);
  process.exit(1);
});
