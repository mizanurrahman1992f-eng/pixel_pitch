import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  createInitialMatchState,
  DEFAULT_MATCH_DURATION,
  EMPTY_INPUT,
  stepMatchState,
} from './src/shared/footballEngine.ts';
import type { MatchState, PlayerInputState } from './src/shared/footballEngine.ts';
import { PRESET_TEAMS } from './src/shared/teamPresets.ts';
import type { TeamConfig } from './src/shared/teamPresets.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

interface RoomSeat {
  clientId: string;
  ws: WebSocket;
  team: TeamConfig;
  ready: boolean;
  input: PlayerInputState;
  prevInput: PlayerInputState;
}

interface GameRoom {
  code: string;
  isPublic: boolean;
  duration: number;
  seats: [RoomSeat | null, RoomSeat | null];
  matchState: MatchState | null;
  loopTimer: ReturnType<typeof setInterval> | null;
  tickCounter: number;
  createdAt: number;
}

interface PublicRoomSummary {
  code: string;
  hostTeamName: string;
  hostShortName: string;
  hostColor: string;
  players: number;
  duration: number;
  inProgress: boolean;
}

export interface PublicRoomView {
  code: string;
  isPublic: boolean;
  duration: number;
  seats: [
    { clientId: string; team: TeamConfig; ready: boolean } | null,
    { clientId: string; team: TeamConfig; ready: boolean } | null,
  ];
  inProgress: boolean;
}

const rooms = new Map<string, GameRoom>();
const clientRoomMap = new Map<string, string>();

function sanitizeTeam(raw: unknown, fallbackIndex = 0): TeamConfig {
  const fallback = PRESET_TEAMS[fallbackIndex % PRESET_TEAMS.length];
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;
  const hexRe = /^#[0-9A-Fa-f]{6}$/;

  const safeColor = (val: unknown, fb: string) =>
    typeof val === 'string' && hexRe.test(val) ? val : fb;

  const validFormations = ['1-1-1', '2-0-1', '1-0-2'];
  const validPatterns = ['solid', 'stripes', 'hoops', 'sash', 'halves'];

  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 18)
      : fallback.name;
  const shortName =
    typeof obj.shortName === 'string' && obj.shortName.trim().length > 0
      ? obj.shortName.trim().toUpperCase().slice(0, 3)
      : fallback.shortName;

  let crest = fallback.crest;
  if (Array.isArray(obj.crest) && obj.crest.length === 256) {
    crest = obj.crest.map((c) => (typeof c === 'string' && hexRe.test(c) ? c : ''));
  }

  return {
    id: typeof obj.id === 'string' ? obj.id.slice(0, 32) : fallback.id,
    name,
    shortName,
    formation: validFormations.includes(String(obj.formation))
      ? (obj.formation as TeamConfig['formation'])
      : fallback.formation,
    pattern: validPatterns.includes(String(obj.pattern))
      ? (obj.pattern as TeamConfig['pattern'])
      : fallback.pattern,
    primaryColor: safeColor(obj.primaryColor, fallback.primaryColor),
    secondaryColor: safeColor(obj.secondaryColor, fallback.secondaryColor),
    shortsColor: safeColor(obj.shortsColor, fallback.shortsColor),
    socksColor: safeColor(obj.socksColor, fallback.socksColor),
    skinTone: safeColor(obj.skinTone, fallback.skinTone),
    hairColor: safeColor(obj.hairColor, fallback.hairColor),
    crest,
  };
}

function sanitizeInput(raw: unknown): PlayerInputState {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_INPUT };
  const obj = raw as Record<string, unknown>;
  const clampAxis = (n: unknown) => {
    const v = typeof n === 'number' && Number.isFinite(n) ? n : 0;
    return Math.max(-1, Math.min(1, v));
  };
  return {
    dx: clampAxis(obj.dx),
    dy: clampAxis(obj.dy),
    sprint: Boolean(obj.sprint),
    pass: Boolean(obj.pass),
    shoot: Boolean(obj.shoot),
    switchPlayer: Boolean(obj.switchPlayer),
  };
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

function toPublicRoomView(room: GameRoom): PublicRoomView {
  return {
    code: room.code,
    isPublic: room.isPublic,
    duration: room.duration,
    seats: [
      room.seats[0]
        ? { clientId: room.seats[0].clientId, team: room.seats[0].team, ready: room.seats[0].ready }
        : null,
      room.seats[1]
        ? { clientId: room.seats[1].clientId, team: room.seats[1].team, ready: room.seats[1].ready }
        : null,
    ],
    inProgress: Boolean(room.matchState && room.matchState.phase !== 'FULLTIME'),
  };
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToRoom(room: GameRoom, payload: unknown) {
  for (const seat of room.seats) {
    if (seat) {
      sendJson(seat.ws, payload);
    }
  }
}

function stopRoomLoop(room: GameRoom) {
  if (room.loopTimer) {
    clearInterval(room.loopTimer);
    room.loopTimer = null;
  }
}

function startRoomMatch(room: GameRoom) {
  const s0 = room.seats[0];
  const s1 = room.seats[1];
  if (!s0 || !s1) return;

  stopRoomLoop(room);
  room.matchState = createInitialMatchState(s0.team, s1.team, room.duration, 'KICKOFF');
  room.tickCounter = 0;
  s0.input = { ...EMPTY_INPUT };
  s0.prevInput = { ...EMPTY_INPUT };
  s1.input = { ...EMPTY_INPUT };
  s1.prevInput = { ...EMPTY_INPUT };

  broadcastToRoom(room, { type: 'room_updated', room: toPublicRoomView(room) });
  broadcastToRoom(room, { type: 'match_state', state: room.matchState });

  const dt = 1 / 60;
  room.loopTimer = setInterval(() => {
    if (!room.matchState || !room.seats[0] || !room.seats[1]) {
      stopRoomLoop(room);
      return;
    }
    const prevPhase = room.matchState.phase;
    stepMatchState(room.matchState, dt, room.seats[0].team, room.seats[1].team, {
      team0Human: true,
      team1Human: true,
      input0: room.seats[0].input,
      input1: room.seats[1].input,
      prevInput0: room.seats[0].prevInput,
      prevInput1: room.seats[1].prevInput,
    });

    room.seats[0].prevInput = { ...room.seats[0].input };
    room.seats[1].prevInput = { ...room.seats[1].input };
    room.tickCounter += 1;

    const importantEvent =
      room.matchState.events.length > 0 || room.matchState.phase !== prevPhase;

    if (importantEvent || room.tickCounter % 2 === 0) {
      broadcastToRoom(room, { type: 'match_state', state: room.matchState });
    }

    if (room.matchState.phase === 'FULLTIME') {
      stopRoomLoop(room);
      room.seats[0].ready = false;
      room.seats[1].ready = false;
      broadcastToRoom(room, { type: 'room_updated', room: toPublicRoomView(room) });
    }
  }, 1000 / 60);
}

function removeClientFromRoom(clientId: string) {
  const code = clientRoomMap.get(clientId);
  if (!code) return;
  clientRoomMap.delete(clientId);

  const room = rooms.get(code);
  if (!room) return;

  if (room.seats[0]?.clientId === clientId) {
    room.seats[0] = null;
  } else if (room.seats[1]?.clientId === clientId) {
    room.seats[1] = null;
  }

  stopRoomLoop(room);
  room.matchState = null;

  // Promote seat 1 to seat 0 if seat 0 left
  if (!room.seats[0] && room.seats[1]) {
    room.seats[0] = room.seats[1];
    room.seats[1] = null;
  }

  if (!room.seats[0] && !room.seats[1]) {
    rooms.delete(code);
    return;
  }

  if (room.seats[0]) {
    room.seats[0].ready = false;
    sendJson(room.seats[0].ws, { type: 'opponent_left' });
    sendJson(room.seats[0].ws, { type: 'room_joined', room: toPublicRoomView(room), seat: 0 });
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/rooms', (_req, res) => {
    const list: PublicRoomSummary[] = [];
    for (const room of rooms.values()) {
      if (!room.isPublic) continue;
      const count = (room.seats[0] ? 1 : 0) + (room.seats[1] ? 1 : 0);
      if (count === 0) continue;
      const host = room.seats[0] || room.seats[1];
      if (!host) continue;
      list.push({
        code: room.code,
        hostTeamName: host.team.name,
        hostShortName: host.team.shortName,
        hostColor: host.team.primaryColor,
        players: count,
        duration: room.duration,
        inProgress: Boolean(room.matchState && room.matchState.phase !== 'FULLTIME'),
      });
    }
    res.json({ rooms: list });
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = `p_${Math.random().toString(36).slice(2, 10)}`;
    sendJson(ws, { type: 'connected', clientId });

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'ping') {
        sendJson(ws, { type: 'pong', ts: msg.ts });
        return;
      }

      if (type === 'leave_room') {
        removeClientFromRoom(clientId);
        return;
      }

      if (type === 'create_room') {
        removeClientFromRoom(clientId);
        const code = generateRoomCode();
        const duration =
          typeof msg.duration === 'number' && [60, 90, 120, 180].includes(msg.duration)
            ? msg.duration
            : DEFAULT_MATCH_DURATION;
        const room: GameRoom = {
          code,
          isPublic: msg.isPublic !== false,
          duration,
          seats: [
            {
              clientId,
              ws,
              team: sanitizeTeam(msg.team, 0),
              ready: false,
              input: { ...EMPTY_INPUT },
              prevInput: { ...EMPTY_INPUT },
            },
            null,
          ],
          matchState: null,
          loopTimer: null,
          tickCounter: 0,
          createdAt: Date.now(),
        };
        rooms.set(code, room);
        clientRoomMap.set(clientId, code);
        sendJson(ws, { type: 'room_joined', room: toPublicRoomView(room), seat: 0 });
        return;
      }

      if (type === 'join_room' || type === 'quick_match') {
        removeClientFromRoom(clientId);
        let targetRoom: GameRoom | undefined;

        if (type === 'quick_match') {
          for (const candidate of rooms.values()) {
            if (candidate.isPublic && candidate.seats[0] && !candidate.seats[1]) {
              targetRoom = candidate;
              break;
            }
          }
          if (!targetRoom) {
            const code = generateRoomCode();
            targetRoom = {
              code,
              isPublic: true,
              duration: DEFAULT_MATCH_DURATION,
              seats: [
                {
                  clientId,
                  ws,
                  team: sanitizeTeam(msg.team, 0),
                  ready: true,
                  input: { ...EMPTY_INPUT },
                  prevInput: { ...EMPTY_INPUT },
                },
                null,
              ],
              matchState: null,
              loopTimer: null,
              tickCounter: 0,
              createdAt: Date.now(),
            };
            rooms.set(code, targetRoom);
            clientRoomMap.set(clientId, code);
            sendJson(ws, { type: 'room_joined', room: toPublicRoomView(targetRoom), seat: 0 });
            return;
          }
        } else {
          const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
          targetRoom = rooms.get(code);
          if (!targetRoom) {
            sendJson(ws, { type: 'error', message: `Match room "${code}" was not found.` });
            return;
          }
        }

        if (targetRoom.seats[0] && targetRoom.seats[1]) {
          sendJson(ws, { type: 'error', message: `Room ${targetRoom.code} is already full.` });
          return;
        }

        const seatIdx: 0 | 1 = targetRoom.seats[0] ? 1 : 0;
        targetRoom.seats[seatIdx] = {
          clientId,
          ws,
          team: sanitizeTeam(msg.team, seatIdx),
          ready: type === 'quick_match',
          input: { ...EMPTY_INPUT },
          prevInput: { ...EMPTY_INPUT },
        };
        clientRoomMap.set(clientId, targetRoom.code);

        sendJson(ws, { type: 'room_joined', room: toPublicRoomView(targetRoom), seat: seatIdx });
        broadcastToRoom(targetRoom, {
          type: 'room_updated',
          room: toPublicRoomView(targetRoom),
        });

        if (
          targetRoom.seats[0]?.ready &&
          targetRoom.seats[1]?.ready &&
          !targetRoom.matchState
        ) {
          startRoomMatch(targetRoom);
        }
        return;
      }

      // Room-bound actions below
      const roomCode = clientRoomMap.get(clientId);
      if (!roomCode) return;
      const room = rooms.get(roomCode);
      if (!room) return;

      const seatIdx: 0 | 1 | -1 =
        room.seats[0]?.clientId === clientId
          ? 0
          : room.seats[1]?.clientId === clientId
            ? 1
            : -1;
      if (seatIdx === -1) return;
      const seat = room.seats[seatIdx];
      if (!seat) return;

      if (type === 'update_team') {
        seat.team = sanitizeTeam(msg.team, seatIdx);
        broadcastToRoom(room, { type: 'room_updated', room: toPublicRoomView(room) });
        return;
      }

      if (type === 'set_ready') {
        seat.ready = Boolean(msg.ready);
        broadcastToRoom(room, { type: 'room_updated', room: toPublicRoomView(room) });
        if (room.seats[0]?.ready && room.seats[1]?.ready) {
          startRoomMatch(room);
        }
        return;
      }

      if (type === 'rematch') {
        seat.ready = true;
        broadcastToRoom(room, { type: 'room_updated', room: toPublicRoomView(room) });
        if (room.seats[0]?.ready && room.seats[1]?.ready) {
          startRoomMatch(room);
        }
        return;
      }

      if (type === 'set_game_plan') {
        const plan = msg.plan;
        if (
          room.matchState &&
          (plan === 'attacking' || plan === 'balanced' || plan === 'defensive')
        ) {
          room.matchState.gamePlans[seatIdx] = plan;
        }
        return;
      }

      if (type === 'input') {
        seat.input = sanitizeInput(msg.input);
      }
    });

    ws.on('close', () => {
      removeClientFromRoom(clientId);
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Pixel Pitch server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
