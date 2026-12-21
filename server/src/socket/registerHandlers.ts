import type { Server, Socket } from 'socket.io';
import type {
  ClientToServerEvents,
  DeductionResult,
  ServerToClientEvents,
} from '../../../shared/types.js';
import type { RoomManager } from '../game/RoomManager.js';

export type TypedIO = Server<ClientToServerEvents, ServerToClientEvents>;
export type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

function safeAck<T>(
  callback: ((res: T) => void) | undefined,
  response: T
): void {
  if (typeof callback === 'function') {
    callback(response);
  }
}

function sanitizeDeductionForOthers(result: DeductionResult): DeductionResult {
  return {
    ...result,
    matchedPoints: [],
    feedback: result.isCorrect
      ? `${result.playerNickname} 탐정이 진상을 간파했습니다!`
      : `${result.playerNickname} 탐정의 추리가 빗나갔습니다.`,
  };
}

export function registerSocketHandlers(
  io: TypedIO,
  roomManager: RoomManager
): void {
  io.on('connection', (socket: TypedSocket) => {
    socket.on('room:create', (payload, callback) => {
      const outcome = roomManager.createRoom(socket.id, payload);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }

      const { roomCode, playerId, reconnectToken, state } = outcome.data;
      socket.join(roomCode);
      safeAck(callback, { ok: true, data: { roomCode, playerId, reconnectToken } });
      io.to(roomCode).emit('room:state', state);
    });

    socket.on('room:join', (payload, callback) => {
      const outcome = roomManager.joinRoom(socket.id, payload);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }

      const { roomCode, playerId, reconnectToken, state } = outcome.data;
      socket.join(roomCode);
      safeAck(callback, { ok: true, data: { roomCode, playerId, reconnectToken } });
      io.to(roomCode).emit('room:state', state);
    });

    socket.on('room:reconnect', (payload, callback) => {
      const outcome = roomManager.reconnectRoom(socket.id, payload);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }

      const {
        roomCode,
        playerId,
        reconnectToken,
        state,
        secretEntries,
        myHints,
        truthReveal,
      } = outcome.data;
      socket.join(roomCode);
      safeAck(callback, {
        ok: true,
        data: {
          roomCode,
          playerId,
          reconnectToken,
          secretEntries,
          myHints,
          truthReveal,
        },
      });
      io.to(roomCode).emit('room:state', state);
    });

    socket.on('room:leave', (callback) => {
      roomManager.leaveRoom(socket.id);
      safeAck(callback, { ok: true });
    });

    socket.on('room:updateSettings', (payload, callback) => {
      const outcome = roomManager.updateSettings(socket.id, payload ?? {});
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      safeAck(callback, { ok: true });
    });

    socket.on('room:addBot', (callback) => {
      const outcome = roomManager.addBot(socket.id);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      safeAck(callback, { ok: true });
    });

    socket.on('room:removeBot', (payload, callback) => {
      const outcome = roomManager.removeBot(socket.id, payload ?? { botId: '' });
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      safeAck(callback, { ok: true });
    });

    socket.on('game:start', async (callback) => {
      const outcome = await roomManager.startGame(socket.id);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      safeAck(callback, { ok: true });
    });

    socket.on('turn:askQuestion', async (payload, callback) => {
      const outcome = await roomManager.askQuestion(socket.id, payload);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }

      const { roomCode, isSecret, entry, secretNotice, pending } = outcome.data;

      if (!pending && entry) {
        if (isSecret) {
          // CRITICAL SECURITY: Secret question & verdict go ONLY to the asking socket.
          socket.emit('qa:secretEntry', entry);
          if (secretNotice) {
            socket.to(roomCode).emit('qa:secretNotice', secretNotice);
          }
        } else {
          io.to(roomCode).emit('qa:publicEntry', entry);
        }
      }

      safeAck(callback, { ok: true });
    });

    socket.on('turn:pass', (callback) => {
      const outcome = roomManager.passTurn(socket.id);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      safeAck(callback, { ok: true });
    });

    socket.on('deduction:submit', async (payload, callback) => {
      const outcome = await roomManager.submitDeduction(socket.id, payload);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }

      const { roomCode, result, truthReveal, roundEnded, pending } = outcome.data;

      if (!pending && result) {
        // Full matchedPoints & feedback go only to the submitting detective;
        // other players receive a sanitized copy so partial hints never leak.
        socket.emit('deduction:result', result);
        socket
          .to(roomCode)
          .emit('deduction:result', sanitizeDeductionForOthers(result));

        // CRITICAL SECURITY: Truth reveal is emitted ONLY to the player who just solved.
        if (truthReveal) {
          socket.emit('spectator:truthReveal', truthReveal);
        }

        if (roundEnded) {
          io.to(roomCode).emit('round:ended', roundEnded);
        }
      }

      safeAck(callback, { ok: true });
    });

    socket.on('spectator:react', (payload, callback) => {
      const outcome = roomManager.spectatorReact(socket.id, payload);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }

      io.to(outcome.data.roomCode).emit(
        'spectator:reaction',
        outcome.data.reaction
      );
      safeAck(callback, { ok: true });
    });

    socket.on('game:forceEndRound', (callback) => {
      const outcome = roomManager.forceEndRound(socket.id);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      safeAck(callback, { ok: true });
    });

    socket.on('round:giveUp', (callback) => {
      const outcome = roomManager.giveUpRound(socket.id);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      safeAck(callback, { ok: true });
    });

    socket.on('round:skipReading', (callback) => {
      const outcome = roomManager.skipReading(socket.id);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      safeAck(callback, { ok: true });
    });

    socket.on('round:revealHint', (callback) => {
      const outcome = roomManager.revealHint(socket.id);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      // Private hint: send strictly to the requesting player socket only.
      socket.emit('round:hintReveal', {
        hint: outcome.data.hint,
        penalty: outcome.data.penalty,
      });
      safeAck(callback, { ok: true });
    });

    socket.on('round:enableHostJudge', (callback) => {
      const outcome = roomManager.enableHostJudgeMode(socket.id);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      // Truth is sent ONLY to the host socket who became the human judge.
      socket.emit('spectator:truthReveal', outcome.data.truthReveal);
      safeAck(callback, { ok: true });
    });

    socket.on('round:judgeQuestionManual', (payload, callback) => {
      const outcome = roomManager.judgeQuestionManual(socket.id, payload);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      const { roomCode, askerSocketId, isSecret, entry, secretNotice, rejectedReason } =
        outcome.data;
      if (rejectedReason) {
        io.to(askerSocketId).emit('system:error', { message: rejectedReason });
      } else if (entry) {
        if (isSecret) {
          io.to(askerSocketId).emit('qa:secretEntry', entry);
          if (secretNotice) {
            io.to(roomCode)
              .except(askerSocketId)
              .emit('qa:secretNotice', secretNotice);
          }
        } else {
          io.to(roomCode).emit('qa:publicEntry', entry);
        }
      }
      safeAck(callback, { ok: true });
    });

    socket.on('round:judgeDeductionManual', (payload, callback) => {
      const outcome = roomManager.judgeDeductionManual(socket.id, payload);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      const { roomCode, submitterSocketId, result, truthReveal, roundEnded } =
        outcome.data;
      io.to(submitterSocketId).emit('deduction:result', result);
      io.to(roomCode)
        .except(submitterSocketId)
        .emit('deduction:result', sanitizeDeductionForOthers(result));
      if (truthReveal) {
        io.to(submitterSocketId).emit('spectator:truthReveal', truthReveal);
      }
      if (roundEnded) {
        io.to(roomCode).emit('round:ended', roundEnded);
      }
      safeAck(callback, { ok: true });
    });

    socket.on('game:nextRound', async (callback) => {
      const outcome = await roomManager.nextRound(socket.id);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      safeAck(callback, { ok: true });
    });

    socket.on('game:restart', (callback) => {
      const outcome = roomManager.restartGame(socket.id);
      if (!outcome.ok) {
        safeAck(callback, { ok: false, error: outcome.error });
        return;
      }
      safeAck(callback, { ok: true });
    });

    socket.on('disconnect', () => {
      roomManager.handleDisconnect(socket.id);
    });
  });
}
