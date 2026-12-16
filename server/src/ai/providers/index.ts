import type { AppConfig } from '../../config/env.js';
import type { AiProvider } from '../types.js';
import { MockProvider } from './mock.js';
import { OllamaProvider } from './ollama.js';
import { OpenAiCompatibleProvider } from './openai-compatible.js';

export function createProvider(config: AppConfig): AiProvider {
  switch (config.ai.provider) {
    case 'ollama':
      return new OllamaProvider({
        baseUrl: config.ai.ollamaBaseUrl,
        model: config.ai.model,
        timeoutMs: config.ai.requestTimeoutMs
      });

    case 'openai-compatible':
      return new OpenAiCompatibleProvider({
        baseUrl: config.ai.openAiBaseUrl,
        model: config.ai.model,
        timeoutMs: config.ai.requestTimeoutMs,
        apiKey: config.ai.openAiApiKey
      });

    case 'mock':
      return new MockProvider();

    default: {
      const exhaustive: never = config.ai.provider;
      throw new Error(`Provedor de IA desconhecido: ${String(exhaustive)}`);
    }
  }
}
