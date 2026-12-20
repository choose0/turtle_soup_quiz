import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveRootEnvPath(): string | undefined {
  const candidates = [
    path.resolve(__dirname, '..', '..', '.env'), // dev: server/src -> root
    path.resolve(__dirname, '..', '..', '..', '..', '.env'), // dist: server/dist/server/src -> root
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '..', '.env'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

const envPath = resolveRootEnvPath();
if (envPath) {
  dotenv.config({ path: envPath });
} else {
  dotenv.config();
}

export type AIMode = 'mock' | 'gemini';

function parsePort(raw: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 65535
    ? parsed
    : fallback;
}

function parseAIMode(raw: string | undefined): AIMode {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'gemini') return 'gemini';
  return 'mock';
}

function parseDevMode(raw: string | undefined): boolean {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === undefined || normalized === '') {
    return process.env.NODE_ENV !== 'production';
  }
  return normalized === 'true' || normalized === '1' || normalized === 'yes';
}

export const PORT: number = parsePort(process.env.PORT, 3001);
export const CLIENT_ORIGIN: string =
  process.env.CLIENT_ORIGIN?.trim() || 'http://localhost:5173';
export const CLIENT_ORIGINS: string[] = CLIENT_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const AI_MODE: AIMode = parseAIMode(process.env.AI_MODE);
export const GEMINI_API_KEY: string = process.env.GEMINI_API_KEY?.trim() || '';
export const GEMINI_MODEL: string =
  process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';

// Optional free-tier backup providers (OpenAI-compatible REST endpoints)
export const GROQ_API_KEY: string = process.env.GROQ_API_KEY?.trim() || '';
export const GROQ_MODEL: string =
  process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile';
export const OPENROUTER_API_KEY: string =
  process.env.OPENROUTER_API_KEY?.trim() || '';
export const OPENROUTER_MODEL: string =
  process.env.OPENROUTER_MODEL?.trim() || 'meta-llama/llama-3.3-70b-instruct:free';

export const ENABLE_DEV_MODE: boolean = parseDevMode(
  process.env.ENABLE_DEV_MODE
);

export const SUPABASE_URL: string =
  process.env.SUPABASE_URL?.trim().replace(/\/+$/, '') || '';
export const SUPABASE_SERVICE_ROLE_KEY: string =
  process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
