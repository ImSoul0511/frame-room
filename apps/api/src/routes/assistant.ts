import { defineRoute, type ApiModule } from '../plugins/route.js';
import {
  assistantChatRequestSchema,
  assistantChatResponseSchema,
  DocsAssistantService,
} from '../services/docs-assistant.js';
import { loadDefaultDocsRetriever } from '../services/docs-rag.js';

export function createAssistantModule(service?: DocsAssistantService): ApiModule {
  return {
    name: 'assistant',
    register(app, deps) {
      const assistant =
        service ??
        new DocsAssistantService(deps.env, loadDefaultDocsRetriever(), fetch, (message, details) =>
          app.log.error(details ?? {}, message),
        );

      defineRoute(app, deps, {
        method: 'POST',
        url: '/v1/assistant/chat',
        summary:
          'Answer user questions about FrameRoom using RAG over system documentation and Groq.',
        access: 'public',
        status: 200,
        body: assistantChatRequestSchema,
        response: assistantChatResponseSchema,
        errors: [429, 502, 503],
        handler: async ({ body }) => assistant.answer(body),
      });
    },
  };
}

export const assistantModule = createAssistantModule();
