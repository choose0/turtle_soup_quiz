import {
  AI_MODE,
  GEMINI_API_KEY,
  GEMINI_MODEL,
  GROQ_API_KEY,
  GROQ_MODEL,
  OPENROUTER_API_KEY,
  OPENROUTER_MODEL,
} from '../config.js';
import type { AIProvider } from './AIProvider.js';
import { FallbackAIProvider, type NamedAIProvider } from './FallbackProvider.js';
import { GeminiProvider } from './GeminiProvider.js';
import { MockProvider } from './MockProvider.js';
import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.js';

export type { AIProvider } from './AIProvider.js';

const PLACEHOLDER_KEYS = new Set([
  '',
  'your_gemini_api_key_here',
  'your_groq_api_key_here',
  'your_openrouter_api_key_here',
  'key_here',
  'your_key',
  'change_me',
]);

function hasValidKey(key: string): boolean {
  return !PLACEHOLDER_KEYS.has(key.trim());
}

export function createAIProvider(): AIProvider {
  if (AI_MODE !== 'gemini') {
    console.log(
      '[AI] Using MockProvider (set AI_MODE=gemini and an API key to enable live AI).'
    );
    return new MockProvider();
  }

  const chain: NamedAIProvider[] = [];

  if (hasValidKey(GEMINI_API_KEY)) {
    chain.push({
      name: `gemini:${GEMINI_MODEL}`,
      provider: new GeminiProvider(GEMINI_API_KEY, GEMINI_MODEL),
    });
  }

  if (hasValidKey(GROQ_API_KEY)) {
    chain.push({
      name: `groq:${GROQ_MODEL}`,
      provider: new OpenAICompatibleProvider({
        name: 'Groq',
        baseUrl: 'https://api.groq.com/openai/v1',
        apiKey: GROQ_API_KEY,
        model: GROQ_MODEL,
      }),
    });
  }

  if (hasValidKey(OPENROUTER_API_KEY)) {
    chain.push({
      name: `openrouter:${OPENROUTER_MODEL}`,
      provider: new OpenAICompatibleProvider({
        name: 'OpenRouter',
        baseUrl: 'https://openrouter.ai/api/v1',
        apiKey: OPENROUTER_API_KEY,
        model: OPENROUTER_MODEL,
        extraHeaders: {
          'HTTP-Referer': 'https://turtle-soup-quiz.onrender.com',
          'X-Title': 'Turtle Soup Quiz',
        },
      }),
    });
  }

  if (chain.length === 0) {
    console.warn(
      '[AI] AI_MODE=gemini requested, but no valid API keys (GEMINI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY) were found. Falling back to MockProvider.'
    );
    return new MockProvider();
  }

  if (chain.length === 1) {
    console.log(`[AI] Using primary provider: ${chain[0].name}`);
    return chain[0].provider;
  }

  console.log(
    `[AI] Using FallbackAIProvider chain: ${chain.map((c) => c.name).join(' -> ')}`
  );
  return new FallbackAIProvider(chain);
}
