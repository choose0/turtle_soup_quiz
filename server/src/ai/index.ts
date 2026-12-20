import { AI_MODE, GEMINI_API_KEY, GEMINI_MODEL } from '../config.js';
import type { AIProvider } from './AIProvider.js';
import { GeminiProvider } from './GeminiProvider.js';
import { MockProvider } from './MockProvider.js';

export type { AIProvider } from './AIProvider.js';

const PLACEHOLDER_KEYS = new Set([
  '',
  'your_gemini_api_key_here',
  'your_key',
  'change_me',
]);

export function createAIProvider(): AIProvider {
  if (AI_MODE === 'gemini') {
    if (!PLACEHOLDER_KEYS.has(GEMINI_API_KEY)) {
      console.log(`[AI] Using GeminiProvider (model=${GEMINI_MODEL})`);
      return new GeminiProvider(GEMINI_API_KEY, GEMINI_MODEL);
    }
    console.warn(
      '[AI] AI_MODE=gemini requested, but GEMINI_API_KEY is missing or still a placeholder. Falling back to MockProvider.'
    );
  } else {
    console.log(
      '[AI] Using MockProvider (set AI_MODE=gemini and GEMINI_API_KEY to use Gemini API).'
    );
  }

  return new MockProvider();
}
