import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  DeductionResult,
  GameFinishedPayload,
  QAEntry,
  RoomSettings,
  RoomState,
  RoundEndPayload,
  SecretNotice,
  ServerToClientEvents,
  SocketResponse,
  SpectatorReactionId,
  SpectatorReactionPayload,
  Verdict,
} from '@shared/types';

export interface TruthRevealPayload {
  caseId: string;
  title: string;
  truthText: string;
  requiredTruthPoints: string[];
}

export interface FloatingReaction extends SpectatorReactionPayload {
  /** Horizontal percentage offset (10..86) for natural scatter */
  offsetX: number;
}

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const SESSION_STORAGE_KEY = 'tsq-session';

interface StoredSession {
  roomCode: string;
  playerId: string;
  reconnectToken: string;
}

function readStoredSession(): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.playerId === 'string' &&
      typeof parsed.reconnectToken === 'string' &&
      parsed.roomCode &&
      parsed.playerId &&
      parsed.reconnectToken
    ) {
      return {
        roomCode: parsed.roomCode,
        playerId: parsed.playerId,
        reconnectToken: parsed.reconnectToken,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function saveStoredSession(session: StoredSession): void {
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

function clearStoredSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      result.push(item);
    }
  }
  return result;
}

export function useGameSocket() {
  const socketRef = useRef<TypedSocket | null>(null);
  const lastRoundRef = useRef<number>(0);
  const errorTimerRef = useRef<number | null>(null);

  const [connected, setConnected] = useState(false);
  const [hasConnectedOnce, setHasConnectedOnce] = useState(false);
  const [aiMode, setAiMode] = useState<string | null>(null);
  const [enableDevMode, setEnableDevMode] = useState(false);

  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [publicQA, setPublicQA] = useState<QAEntry[]>([]);
  const [secretNotices, setSecretNotices] = useState<SecretNotice[]>([]);
  const [secretEntries, setSecretEntries] = useState<QAEntry[]>([]);
  const [myHints, setMyHints] = useState<string[]>([]);
  const [myTruthReveal, setMyTruthReveal] = useState<TruthRevealPayload | null>(null);
  const [roundEnd, setRoundEnd] = useState<RoundEndPayload | null>(null);
  const [gameFinished, setGameFinished] = useState<GameFinishedPayload | null>(null);
  const [lastDeductionResult, setLastDeductionResult] = useState<DeductionResult | null>(null);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const showError = useCallback((msg: string) => {
    setErrorMessage(msg);
    if (errorTimerRef.current) {
      window.clearTimeout(errorTimerRef.current);
    }
    errorTimerRef.current = window.setTimeout(() => {
      setErrorMessage(null);
      errorTimerRef.current = null;
    }, 4500);
  }, []);

  const clearError = useCallback(() => {
    if (errorTimerRef.current) {
      window.clearTimeout(errorTimerRef.current);
      errorTimerRef.current = null;
    }
    setErrorMessage(null);
  }, []);

  const clearLastDeductionResult = useCallback(() => {
    setLastDeductionResult(null);
  }, []);

  // Fetch server health metadata (aiMode & enableDevMode)
  useEffect(() => {
    let active = true;
    const fetchHealth = async () => {
      try {
        const res = await fetch('/api/health');
        if (!res.ok) return;
        const data = (await res.json()) as Record<string, unknown>;
        if (!active) return;
        if (typeof data.aiMode === 'string') {
          setAiMode(data.aiMode);
        }
        if (typeof data.enableDevMode === 'boolean') {
          setEnableDevMode(data.enableDevMode);
        }
      } catch {
        // Server might still be starting; keep defaults silently
      }
    };
    void fetchHealth();
    return () => {
      active = false;
    };
  }, []);

  // Initialize Socket.io connection
  useEffect(() => {
    const socket: TypedSocket = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
    });
    socketRef.current = socket;

    const handleConnect = () => {
      setConnected(true);
      setHasConnectedOnce(true);

      const saved = readStoredSession();
      if (saved) {
        socket.emit('room:reconnect', saved, (res) => {
          if (res.ok && res.data) {
            setMyPlayerId(res.data.playerId);
            setSecretEntries(dedupeById(res.data.secretEntries));
            if (Array.isArray(res.data.myHints)) {
              setMyHints(res.data.myHints);
            }
            if (res.data.truthReveal) {
              setMyTruthReveal(res.data.truthReveal);
            }
            saveStoredSession({
              roomCode: res.data.roomCode,
              playerId: res.data.playerId,
              reconnectToken: res.data.reconnectToken,
            });
          } else {
            clearStoredSession();
          }
        });
      }
    };

    const handleDisconnect = () => {
      setConnected(false);
    };

    const handleRoomState = (state: RoomState) => {
      setRoomState(state);
      setPublicQA(dedupeById(state.publicQA));
      setSecretNotices(dedupeById(state.secretNotices));

      // Reset per-round client-only caches on new round or back to lobby
      if (state.phase === 'LOBBY') {
        lastRoundRef.current = 0;
        setSecretEntries([]);
        setMyHints([]);
        setMyTruthReveal(null);
        setRoundEnd(null);
        setGameFinished(null);
        setLastDeductionResult(null);
      } else if (state.phase === 'IN_GAME' && state.currentRound !== lastRoundRef.current) {
        lastRoundRef.current = state.currentRound;
        setSecretEntries([]);
        setMyHints([]);
        setMyTruthReveal(null);
        setRoundEnd(null);
        setLastDeductionResult(null);
      }
    };

    const handlePublicEntry = (entry: QAEntry) => {
      setPublicQA((prev) => dedupeById([...prev, entry]));
    };

    const handleSecretNotice = (notice: SecretNotice) => {
      setSecretNotices((prev) => dedupeById([...prev, notice]));
    };

    const handleSecretEntry = (entry: QAEntry) => {
      setSecretEntries((prev) => dedupeById([...prev, entry]));
    };

    const handleDeductionResult = (result: DeductionResult) => {
      setLastDeductionResult(result);
    };

    const handleTruthReveal = (payload: TruthRevealPayload) => {
      setMyTruthReveal(payload);
    };

    const handleHintReveal = (payload: { hint: string; penalty: number }) => {
      setMyHints((prev) => (prev.includes(payload.hint) ? prev : [...prev, payload.hint]));
    };

    const handleReaction = (payload: SpectatorReactionPayload) => {
      const floating: FloatingReaction = {
        ...payload,
        offsetX: 12 + Math.random() * 74,
      };
      setReactions((prev) => [...prev.slice(-14), floating]);
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== payload.id));
      }, 2900);
    };

    const handleRoundEnded = (payload: RoundEndPayload) => {
      setRoundEnd(payload);
    };

    const handleGameFinished = (payload: GameFinishedPayload) => {
      setGameFinished(payload);
    };

    const handleSystemError = (payload: { message: string }) => {
      showError(payload.message);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('room:state', handleRoomState);
    socket.on('qa:publicEntry', handlePublicEntry);
    socket.on('qa:secretNotice', handleSecretNotice);
    socket.on('qa:secretEntry', handleSecretEntry);
    socket.on('deduction:result', handleDeductionResult);
    socket.on('spectator:truthReveal', handleTruthReveal);
    socket.on('round:hintReveal', handleHintReveal);
    socket.on('spectator:reaction', handleReaction);
    socket.on('round:ended', handleRoundEnded);
    socket.on('game:finished', handleGameFinished);
    socket.on('system:error', handleSystemError);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('room:state', handleRoomState);
      socket.off('qa:publicEntry', handlePublicEntry);
      socket.off('qa:secretNotice', handleSecretNotice);
      socket.off('qa:secretEntry', handleSecretEntry);
      socket.off('deduction:result', handleDeductionResult);
      socket.off('spectator:truthReveal', handleTruthReveal);
      socket.off('round:hintReveal', handleHintReveal);
      socket.off('spectator:reaction', handleReaction);
      socket.off('round:ended', handleRoundEnded);
      socket.off('game:finished', handleGameFinished);
      socket.off('system:error', handleSystemError);
      socket.disconnect();
      socketRef.current = null;
      if (errorTimerRef.current) {
        window.clearTimeout(errorTimerRef.current);
      }
    };
  }, [showError]);

  // --- Typed Action Helpers ---

  const createRoom = useCallback(
    (nickname: string, isDevMode = false) =>
      new Promise<SocketResponse<{ roomCode: string; playerId: string }>>((resolve) => {
        const socket = socketRef.current;
        if (!socket || !socket.connected) {
          const msg = '서버에 연결되어 있지 않습니다. 잠시 후 다시 시도해 주세요.';
          showError(msg);
          resolve({ ok: false, error: msg });
          return;
        }
        socket.emit('room:create', { nickname, isDevMode }, (res) => {
          if (res.ok && res.data) {
            setMyPlayerId(res.data.playerId);
            saveStoredSession({
              roomCode: res.data.roomCode,
              playerId: res.data.playerId,
              reconnectToken: res.data.reconnectToken,
            });
          } else if (res.error) {
            showError(res.error);
          }
          resolve(res);
        });
      }),
    [showError]
  );

  const joinRoom = useCallback(
    (roomCode: string, nickname: string) =>
      new Promise<SocketResponse<{ roomCode: string; playerId: string }>>((resolve) => {
        const socket = socketRef.current;
        if (!socket || !socket.connected) {
          const msg = '서버에 연결되어 있지 않습니다. 잠시 후 다시 시도해 주세요.';
          showError(msg);
          resolve({ ok: false, error: msg });
          return;
        }
        socket.emit('room:join', { roomCode: roomCode.trim().toUpperCase(), nickname }, (res) => {
          if (res.ok && res.data) {
            setMyPlayerId(res.data.playerId);
            saveStoredSession({
              roomCode: res.data.roomCode,
              playerId: res.data.playerId,
              reconnectToken: res.data.reconnectToken,
            });
          } else if (res.error) {
            showError(res.error);
          }
          resolve(res);
        });
      }),
    [showError]
  );

  const updateSettings = useCallback(
    (patch: Partial<RoomSettings>) =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('room:updateSettings', patch, (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const addBot = useCallback(
    () =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('room:addBot', (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const removeBot = useCallback(
    (botId: string) =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('room:removeBot', { botId }, (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const startGame = useCallback(
    () =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('game:start', (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const askQuestion = useCallback(
    (text: string, isSecret: boolean) =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('turn:askQuestion', { text, isSecret }, (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const submitDeduction = useCallback(
    (answer: string) =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('deduction:submit', { answer }, (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const sendReaction = useCallback((reactionId: SpectatorReactionId) => {
    const socket = socketRef.current;
    if (!socket) return;
    socket.emit('spectator:react', { reactionId });
  }, []);

  const forceEndRound = useCallback(
    () =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('game:forceEndRound', (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const nextRound = useCallback(
    () =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('game:nextRound', (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const restartGame = useCallback(
    () =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('game:restart', (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const skipReading = useCallback(
    () =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('round:skipReading', (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const passTurn = useCallback(
    () =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('turn:pass', (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const giveUpRound = useCallback(
    () =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('round:giveUp', (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const revealHint = useCallback(
    () =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('round:revealHint', (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const enableHostJudge = useCallback(
    () =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('round:enableHostJudge', (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const judgeQuestionManual = useCallback(
    (verdict: Verdict, isKeyClue: boolean, comment?: string) =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('round:judgeQuestionManual', { verdict, isKeyClue, comment }, (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const judgeDeductionManual = useCallback(
    (isCorrect: boolean, feedback?: string) =>
      new Promise<SocketResponse>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: '연결 없음' });
        socket.emit('round:judgeDeductionManual', { isCorrect, feedback }, (res) => {
          if (!res.ok && res.error) showError(res.error);
          resolve(res);
        });
      }),
    [showError]
  );

  const leaveRoom = useCallback(() => {
    clearStoredSession();
    const socket = socketRef.current;
    if (socket && socket.connected) {
      socket.emit('room:leave');
    }
    lastRoundRef.current = 0;
    setRoomState(null);
    setMyPlayerId(null);
    setPublicQA([]);
    setSecretNotices([]);
    setSecretEntries([]);
    setMyHints([]);
    setMyTruthReveal(null);
    setRoundEnd(null);
    setGameFinished(null);
    setLastDeductionResult(null);
  }, []);

  return {
    connected,
    reconnecting: hasConnectedOnce && !connected,
    aiMode,
    enableDevMode,
    roomState,
    myPlayerId,
    publicQA,
    secretNotices,
    secretEntries,
    myHints,
    myTruthReveal,
    roundEnd,
    gameFinished,
    lastDeductionResult,
    reactions,
    errorMessage,
    clearError,
    clearLastDeductionResult,
    createRoom,
    joinRoom,
    updateSettings,
    addBot,
    removeBot,
    startGame,
    askQuestion,
    submitDeduction,
    sendReaction,
    forceEndRound,
    nextRound,
    restartGame,
    skipReading,
    passTurn,
    giveUpRound,
    revealHint,
    enableHostJudge,
    judgeQuestionManual,
    judgeDeductionManual,
    leaveRoom,
  };
}
