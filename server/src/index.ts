import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '../../shared/types.js';
import { createAIProvider } from './ai/index.js';
import { JsonCaseRepository } from './cases/CaseRepository.js';
import {
  CLIENT_ORIGINS,
  ENABLE_DEV_MODE,
  GEMINI_MODEL,
  PORT,
} from './config.js';
import { RoomManager } from './game/RoomManager.js';
import { registerSocketHandlers } from './socket/registerHandlers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveClientDistDir(): string | null {
  const candidates = [
    path.resolve(__dirname, '..', '..', 'client', 'dist'), // dev: server/src -> root/client/dist
    path.resolve(__dirname, '..', '..', '..', '..', 'client', 'dist'), // dist: server/dist/server/src -> root/client/dist
    path.resolve(process.cwd(), 'client', 'dist'),
    path.resolve(process.cwd(), '..', 'client', 'dist'),
  ];

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return null;
}

const caseRepository = new JsonCaseRepository();
const aiProvider = createAIProvider();
const clientDistDir = resolveClientDistDir();

const corsOrigin =
  CLIENT_ORIGINS.length === 1 ? CLIENT_ORIGINS[0] : CLIENT_ORIGINS;

const app = express();
app.use(cors({ origin: corsOrigin, credentials: true }));
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    aiMode: aiProvider.mode,
    enableDevMode: ENABLE_DEV_MODE,
    caseCount: caseRepository.count(),
  });
});

if (clientDistDir) {
  const indexHtmlPath = path.join(clientDistDir, 'index.html');
  app.use(express.static(clientDistDir));
  app.get('*', (req, res, next) => {
    if (
      req.path === '/api' ||
      req.path.startsWith('/api/') ||
      req.path.startsWith('/socket.io')
    ) {
      return next();
    }
    res.sendFile(indexHtmlPath);
  });
}

const httpServer = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: {
    origin: corsOrigin,
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

const roomManager = new RoomManager(
  caseRepository,
  aiProvider,
  ENABLE_DEV_MODE,
  {
    onStateChange: (roomCode, state) => {
      io.to(roomCode).emit('room:state', state);
    },
    onPublicQA: (roomCode, entry) => {
      io.to(roomCode).emit('qa:publicEntry', entry);
    },
    onRoundEnded: (roomCode, payload) => {
      io.to(roomCode).emit('round:ended', payload);
    },
    onGameFinished: (roomCode, payload) => {
      io.to(roomCode).emit('game:finished', payload);
    },
  }
);

registerSocketHandlers(io, roomManager);

httpServer.listen(PORT, () => {
  console.log('====================================================');
  console.log('  안개 낀 저택의 바다거북 — Server Started');
  console.log(`  Port          : http://localhost:${PORT}`);
  console.log(`  Client Origin : ${CLIENT_ORIGINS.join(', ')}`);
  console.log(
    `  AI Mode       : ${aiProvider.mode}${aiProvider.mode === 'gemini' ? ` (${GEMINI_MODEL})` : ''}`
  );
  console.log(`  Dev Mode      : ${ENABLE_DEV_MODE}`);
  console.log(`  Loaded Cases  : ${caseRepository.count()}`);
  console.log(
    `  Static Client : ${clientDistDir ?? '(not found — API-only mode)'}`
  );
  console.log('====================================================');
});

function shutdown(signal: string): void {
  console.log(`\n[Server] Received ${signal}, shutting down...`);
  roomManager.dispose();
  io.close(() => {
    httpServer.close(() => {
      process.exit(0);
    });
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
