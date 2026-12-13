import { z } from 'zod';

import type { ApiEnv } from '../config/env.js';
import { ApiError } from '../lib/errors.js';
import { normalizeText, type KnowledgeRetriever, type RetrievedChunk } from './docs-rag.js';

export const assistantMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(2000),
});

export const assistantChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  language: z.enum(['en', 'vi']).default('en'),
  history: z.array(assistantMessageSchema).max(8).default([]),
});

export const assistantSourceSchema = z.object({
  title: z.string(),
  source: z.string(),
  routes: z.array(z.string()),
});

export const assistantChatResponseSchema = z.object({
  reply: z.string(),
  sources: z.array(assistantSourceSchema),
  model: z.string(),
});

export type AssistantChatInput = z.infer<typeof assistantChatRequestSchema>;
export type AssistantChatResult = z.infer<typeof assistantChatResponseSchema>;

const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';

const groqResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable().optional(),
        }),
      }),
    )
    .min(1),
});

function hasVietnameseCharacters(text: string): boolean {
  return /[ĂăÂâĐđÊêÔôƠơƯư\u1EA0-\u1EF9]/u.test(text);
}

// Keep the common walkthrough available even when the model is offline.
// Only match an overview. Specific questions (changes, pricing, etc.) need retrieval.
function bookingOverview(message: string, language: 'vi' | 'en'): AssistantChatResult | undefined {
  const question = normalizeText(message)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\b(?:(?:tren|on|using) )?frameroom\b/g, '')
    .replace(/ +/g, ' ')
    .trim();
  const topic = question
    .replace(/^(xin chao|chao ban|cho minh hoi) /, '')
    .replace(/^(quy trinh|huong dan|cach|lam sao|lam the nao|minh muon) (de )?/, '')
    .replace(/ (a|voi)$/, '')
    .replace(/ (the nao|nhu the nao|ra sao|o dau|lam sao)$/, '');
  const vi =
    /^(dat lich|book lich)( chup)?( anh)?$/.test(topic) || /^(dat|book) chup( anh)?$/.test(topic);
  const en =
    /^how (can i|do i|to) book (a )?(photo ?shoot|shoot|session)$/.test(question) ||
    /^how does (the )?booking( workflow| process)? work$/.test(question) ||
    /^booking (workflow|process)$/.test(question);
  if (!vi && !en) return;
  const steps =
    vi || language === 'vi'
      ? [
          'Đăng nhập, mở hồ sơ nhiếp ảnh gia hoặc studio và chọn gói dịch vụ phù hợp.',
          'Nhấn “Chọn gói này”, chọn dự án có sẵn hoặc tạo dự án mới.',
          'Mô tả ý tưởng, chọn ngày giờ chụp và kiểm tra chi phí. Nhấn “Gửi lời mời đặt lịch”.',
          'Theo dõi lời mời trong Lịch chụp. Sau khi hai bên thống nhất nội dung chụp, nhiếp ảnh gia hoặc studio sẽ xác nhận lịch.',
        ]
      : [
          'Sign in and open a service on a photographer or studio profile.',
          'Click “Choose this service” and select a project or create one.',
          'Describe your idea, choose a date and time, check the price and click “Send booking invitation”.',
          'Track the invitation in Bookings. Once both sides agree on the shoot details, the photographer or studio confirms the booking.',
        ];
  return {
    reply: steps.map((step, index) => `${index + 1}. ${step}`).join('\n'),
    sources: [
      {
        source: 'docs/product/system-guide.md',
        title: 'Booking lifecycle and Shoot Brief',
        routes: ['/photographers', '/studios', '/bookings'],
      },
    ],
    model: 'system-guide',
  };
}

function buildSystemPrompt(chunks: RetrievedChunk[], preferredLanguage: 'en' | 'vi'): string {
  const languageInstruction =
    preferredLanguage === 'vi'
      ? 'Reply in warm, natural, everyday Vietnamese (avoid mixing unnecessary English UI labels unless it is a proper feature name like FrameRoom, Studio, or Shoot Room).'
      : 'Reply in warm, clear, natural English.';

  const contextBlock =
    chunks.length > 0
      ? chunks
          .map(
            (chunk, index) =>
              `[Source ${index + 1}: ${chunk.title} (${chunk.source})]\n${chunk.content}`,
          )
          .join('\n\n---\n\n')
      : 'No matching documentation sections were found for this query.';

  return [
    'You are Froom, the FrameRoom help assistant and a friendly support guide.',
    languageInstruction,
    'Rules:',
    '- Base your answer strictly on the Documentation Context below. Do not invent features, button names, prices, or policies that are not documented.',
    '- Write like a helpful human support agent for everyday users: NEVER write raw URL paths like /studio, /bookings, /portfolio, or /support. Instead, refer to pages naturally by name (for example in Vietnamese: "trang Quản lý Studio", "mục Lịch chụp", "trang Hồ sơ ảnh", "Trung tâm hỗ trợ").',
    '- Keep answers short and easy to read in a small chat bubble (around 3 to 5 concise steps or bullet points).',
    '- Output plain text only: do NOT use Markdown syntax such as **, *, #, >, or backticks.',
    '- If the documentation does not cover the question, politely say you do not have that information and suggest visiting the Help centre or contacting the FrameRoom team.',
    '',
    'Documentation Context:',
    contextBlock,
  ].join('\n');
}

export class DocsAssistantService {
  constructor(
    private readonly env: Pick<ApiEnv, 'GROQ_API_KEY' | 'GROQ_MODEL'>,
    private readonly retriever: KnowledgeRetriever,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly logError?: (message: string, details?: unknown) => void,
  ) {}

  get isConfigured(): boolean {
    return Boolean(this.env.GROQ_API_KEY);
  }

  async answer(input: AssistantChatInput): Promise<AssistantChatResult> {
    const overview = bookingOverview(input.message, input.language);
    if (overview) return overview;
    if (!this.env.GROQ_API_KEY) {
      throw new ApiError(
        503,
        'SERVICE_UNAVAILABLE',
        'assistant_not_configured',
        'Assistant is not configured. Set GROQ_API_KEY on the API server.',
      );
    }

    // Only reuse previous user turn for very short follow-ups that aren't standalone questions.
    const previousUserTurn = [...input.history].reverse().find((item) => item.role === 'user');
    const isShortFollowUp =
      input.message.length < 25 &&
      Boolean(previousUserTurn) &&
      !/^(bạn|ban|who|what|hello|hi|chào|chao|xin chào)/i.test(input.message);
    const retrievalQuery =
      isShortFollowUp && previousUserTurn
        ? `${previousUserTurn.content} ${input.message}`
        : input.message;

    const retrieved = this.retriever.retrieve(retrievalQuery, 4);
    const relevantSources = retrieved.filter((chunk) => chunk.score >= 2.0);
    const effectiveLanguage: 'en' | 'vi' = hasVietnameseCharacters(input.message)
      ? 'vi'
      : input.language;

    const messages = [
      { role: 'system' as const, content: buildSystemPrompt(retrieved, effectiveLanguage) },
      ...input.history.slice(-6).map((item) => ({
        role: item.role,
        content: item.content,
      })),
      { role: 'user' as const, content: input.message },
    ];

    let response: Response;
    try {
      const payload: Record<string, unknown> = {
        model: this.env.GROQ_MODEL,
        messages,
        temperature: 0.2,
        max_completion_tokens: 1200,
      };
      if (this.env.GROQ_MODEL.includes('gpt-oss')) {
        payload.reasoning_effort = 'low';
      }

      response = await this.fetchImpl(GROQ_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.env.GROQ_API_KEY}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(25000),
      });
    } catch (error) {
      this.logError?.('Groq API network request failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw new ApiError(
        502,
        'SERVICE_UNAVAILABLE',
        'assistant_upstream_failed',
        'Could not reach the Groq assistant service.',
      );
    }

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      this.logError?.('Groq API returned non-OK status', {
        status: response.status,
        model: this.env.GROQ_MODEL,
        body: errorBody.slice(0, 500),
      });
      if (response.status === 429) {
        throw new ApiError(
          429,
          'RATE_LIMITED',
          'assistant_rate_limited',
          'Assistant is temporarily busy. Please try again in a moment.',
        );
      }
      throw new ApiError(
        502,
        'SERVICE_UNAVAILABLE',
        'assistant_upstream_failed',
        `Groq API responded with status ${response.status}.`,
      );
    }

    const rawJson: unknown = await response.json();
    const parsed = groqResponseSchema.safeParse(rawJson);
    const reply = parsed.success ? parsed.data.choices[0]?.message.content?.trim() : undefined;
    if (!reply) {
      throw new ApiError(
        502,
        'SERVICE_UNAVAILABLE',
        'assistant_empty_response',
        'Assistant returned an empty response.',
      );
    }

    return {
      reply: reply.replace(/\\[ \t]*\r?\n/g, '\n').replace(/[ \t]+\n/g, '\n'),
      sources: relevantSources.map((chunk) => ({
        title: chunk.title,
        source: chunk.source,
        routes: chunk.routes,
      })),
      model: this.env.GROQ_MODEL,
    };
  }
}
