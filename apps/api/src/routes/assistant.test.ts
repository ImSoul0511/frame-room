import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../app.js';
import { envSchema } from '../config/env.js';
import { DocsAssistantService } from '../services/docs-assistant.js';
import {
  chunkMarkdownDocument,
  expandBilingualQuery,
  loadDefaultDocsRetriever,
} from '../services/docs-rag.js';

const apps: ReturnType<typeof buildApp>[] = [];

function createApp(env: Record<string, string> = {}) {
  const app = buildApp(envSchema.parse({ LOG_LEVEL: 'silent', ...env }));
  apps.push(app);
  return app;
}

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('docs RAG retriever', () => {
  it('chunks markdown by headings and extracts app routes', () => {
    const chunks = chunkMarkdownDocument(
      'sample.md',
      [
        '# Guide',
        '## Booking flow',
        'Manage bookings at `/bookings` and view services at `/services/:id`.',
        '### Proofing',
        'Select your favorite photos in the booking gallery before final delivery.',
      ].join('\n'),
    );

    expect(chunks).toHaveLength(2);
    expect(chunks[0]?.title).toBe('Guide > Booking flow');
    expect(chunks[0]?.routes).toEqual(['/bookings']);
    expect(chunks[1]?.title).toBe('Guide > Booking flow > Proofing');
  });

  it('expands Vietnamese domain terms and retrieves matching FrameRoom docs', () => {
    expect(expandBilingualQuery('Cách đặt lịch chụp và chọn ảnh')).toContain('booking');
    expect(expandBilingualQuery('Cách đặt lịch chụp và chọn ảnh')).toContain('proofing');

    const retriever = loadDefaultDocsRetriever();
    expect(retriever.chunkCount).toBeGreaterThan(5);

    const viBooking = retriever.retrieve('Làm sao để đặt lịch chụp và chọn ảnh?', 4);
    expect(viBooking.length).toBeGreaterThan(0);
    expect(viBooking.some((chunk) => chunk.title.toLowerCase().includes('booking'))).toBe(true);
    expect(viBooking.some((chunk) => chunk.routes.includes('/bookings'))).toBe(true);

    const viStudio = retriever.retrieve('Làm sao tạo và quản lý studio?', 4);
    expect(viStudio.some((chunk) => chunk.routes.includes('/studio'))).toBe(true);
  });
});

describe('DocsAssistantService', () => {
  it('calls Groq with retrieved documentation context and returns reply with sources', async () => {
    const retriever = loadDefaultDocsRetriever();
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'Xin chào!  \\\nStudio xác nhận lịch. Xem tại /bookings.',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const service = new DocsAssistantService(
      { GROQ_API_KEY: 'test-groq-key', GROQ_MODEL: 'openai/gpt-oss-20b' },
      retriever,
      mockFetch,
    );

    const result = await service.answer({
      message: 'Khi đặt lịch chụp với studio, ai xác nhận lịch?',
      language: 'vi',
      history: [],
    });

    expect(result.reply).toBe('Xin chào!\nStudio xác nhận lịch. Xem tại /bookings.');
    expect(result.model).toBe('openai/gpt-oss-20b');
    expect(result.sources.length).toBeGreaterThan(0);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] ?? [];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    const body = JSON.parse(String(init?.body)) as {
      model: string;
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.model).toBe('openai/gpt-oss-20b');
    expect(body.messages[0]?.role).toBe('system');
    expect(body.messages[0]?.content).toContain('Documentation Context:');
    expect(body.messages[0]?.content).toContain('Booking');
  });

  it('maps Groq 429 responses to assistant_rate_limited', async () => {
    const retriever = loadDefaultDocsRetriever();
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 429 }));

    const service = new DocsAssistantService(
      { GROQ_API_KEY: 'test-groq-key', GROQ_MODEL: 'openai/gpt-oss-20b' },
      retriever,
      mockFetch,
    );

    await expect(
      service.answer({ message: 'How does FrameRoom work?', language: 'en', history: [] }),
    ).rejects.toMatchObject({ status: 429, reason: 'assistant_rate_limited' });
  });
});

describe('POST /v1/assistant/chat', () => {
  it.each([
    'Quy trình đặt lịch chụp trên FrameRoom thế nào?',
    'Làm sao để đặt lịch chụp ảnh?',
    'cach book lich',
    'How does the booking workflow work?',
  ])('answers the booking walkthrough without model speculation: %s', async (message) => {
    const response = await createApp().inject({
      method: 'POST',
      url: '/v1/assistant/chat',
      payload: { message, language: 'en' },
    });
    expect(response.statusCode).toBe(200);
    const { reply, sources } = response.json().data;
    expect(reply).toContain(
      message.startsWith('How') ? 'Send booking invitation' : 'Gửi lời mời đặt lịch',
    );
    expect(sources[0].routes).toContain('/bookings');
  });

  it('returns 503 when GROQ_API_KEY is not configured', async () => {
    const response = await createApp().inject({
      method: 'POST',
      url: '/v1/assistant/chat',
      payload: { message: 'How do I reschedule a booking?', language: 'en' },
    });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.details[0]?.reason).toBe('assistant_not_configured');
  });

  it('validates empty messages with 400', async () => {
    const response = await createApp({ GROQ_API_KEY: 'test-key' }).inject({
      method: 'POST',
      url: '/v1/assistant/chat',
      payload: { message: '   ', language: 'vi' },
    });

    expect(response.statusCode).toBe(400);
  });
});
