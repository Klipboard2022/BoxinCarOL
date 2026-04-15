const express = require('express');
const cors = require('cors');

const app = express();
app.use(express.json({ limit: '256kb' }));

const PORT = Number(process.env.PORT || 8080);
const ROOM_IDLE_TTL_MS = Math.max(60 * 1000, Number(process.env.ROOM_IDLE_TTL_MS || 30 * 60 * 1000));
const MAX_MESSAGES_PER_ROOM = Math.max(1000, Number(process.env.MAX_MESSAGES_PER_ROOM || 8000));
const CORS_ORIGINS = String(process.env.CORS_ORIGINS || '*').trim();

const corsOptions = {
  origin(origin, callback) {
    if (!origin || CORS_ORIGINS === '*') {
      callback(null, true);
      return;
    }

    const allowed = CORS_ORIGINS.split(',').map((entry) => entry.trim()).filter(Boolean);
    if (allowed.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error('CORS blocked: origin not allowed'));
  },
  credentials: false,
};

app.use(cors(corsOptions));

/** @type {Map<string, {players: Map<string, {peerCode: string, lastSeenMs: number, ready: boolean}>, messages: Array<{seq:number, senderId:string, line:string}>, nextSeq:number, updatedAt:number}>} */
const rooms = new Map();

function normalizeRoomCode(value) {
  return String(value || '').trim().toUpperCase();
}

function nowMs() {
  return Date.now();
}

function pruneRooms() {
  const cutoff = nowMs() - ROOM_IDLE_TTL_MS;
  for (const [code, room] of rooms.entries()) {
    if (room.updatedAt < cutoff) {
      rooms.delete(code);
    }
  }
}

function ensureRoom(roomCode) {
  let room = rooms.get(roomCode);
  if (!room) {
    room = {
      players: new Map(),
      messages: [],
      nextSeq: 1,
      updatedAt: nowMs(),
    };
    rooms.set(roomCode, room);
  }
  room.updatedAt = nowMs();
  return room;
}

function getRemotePeerCode(room, playerId) {
  for (const [id, member] of room.players.entries()) {
    if (id !== playerId && member.peerCode) {
      return member.peerCode;
    }
  }
  return '';
}

function getRemoteReady(room, playerId) {
  for (const [id, member] of room.players.entries()) {
    if (id !== playerId) {
      return !!member.ready;
    }
  }
  return false;
}

function toError(res, status, message) {
  res.status(status).json({ ok: false, error: message });
}

app.post('/v1/multiplayer/host', (req, res) => {
  pruneRooms();
  const roomCode = normalizeRoomCode(req.body?.roomCode);
  const playerId = String(req.body?.playerId || '').trim();
  const peerCode = String(req.body?.peerCode || '').trim();

  if (!roomCode || !playerId) {
    return toError(res, 400, 'roomCode and playerId are required');
  }

  const room = ensureRoom(roomCode);
  const existing = room.players.get(playerId);
  room.players.set(playerId, {
    peerCode: peerCode || (existing?.peerCode || ''),
    lastSeenMs: nowMs(),
    ready: false,
  });

  return res.json({
    ok: true,
    roomCode,
    remotePeerCode: getRemotePeerCode(room, playerId),
    remoteReady: getRemoteReady(room, playerId),
    nextSeq: room.nextSeq - 1,
  });
});

app.post('/v1/multiplayer/join', (req, res) => {
  pruneRooms();
  const roomCode = normalizeRoomCode(req.body?.roomCode);
  const playerId = String(req.body?.playerId || '').trim();
  const peerCode = String(req.body?.peerCode || '').trim();

  if (!roomCode || !playerId) {
    return toError(res, 400, 'roomCode and playerId are required');
  }

  const room = rooms.get(roomCode);
  if (!room) {
    return toError(res, 404, 'room not found');
  }

  const existing = room.players.get(playerId);
  room.players.set(playerId, {
    peerCode: peerCode || (existing?.peerCode || ''),
    lastSeenMs: nowMs(),
    ready: false,
  });
  room.updatedAt = nowMs();

  return res.json({
    ok: true,
    roomCode,
    remotePeerCode: getRemotePeerCode(room, playerId),
    remoteReady: getRemoteReady(room, playerId),
    nextSeq: room.nextSeq - 1,
  });
});

app.post('/v1/multiplayer/push', (req, res) => {
  pruneRooms();
  const roomCode = normalizeRoomCode(req.body?.roomCode);
  const playerId = String(req.body?.playerId || '').trim();
  const lines = Array.isArray(req.body?.lines) ? req.body.lines : [];

  if (!roomCode || !playerId) {
    return toError(res, 400, 'roomCode and playerId are required');
  }

  const room = rooms.get(roomCode);
  if (!room) {
    return toError(res, 404, 'room not found');
  }

  const player = room.players.get(playerId);
  if (!player) {
    return toError(res, 403, 'player not in room');
  }

  player.lastSeenMs = nowMs();

  for (const raw of lines) {
    const line = String(raw || '').trim();
    if (!line) {
      continue;
    }

    if (line.startsWith('READY|')) {
      player.ready = line === 'READY|1';
    }

    room.messages.push({
      seq: room.nextSeq++,
      senderId: playerId,
      line,
    });
  }

  if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
    room.messages.splice(0, room.messages.length - MAX_MESSAGES_PER_ROOM);
  }

  room.updatedAt = nowMs();

  return res.json({
    ok: true,
    remotePeerCode: getRemotePeerCode(room, playerId),
    remoteReady: getRemoteReady(room, playerId),
    startUtcMs: 0,
  });
});

app.post('/v1/multiplayer/poll', (req, res) => {
  pruneRooms();
  const roomCode = normalizeRoomCode(req.body?.roomCode);
  const playerId = String(req.body?.playerId || '').trim();
  const sinceSeq = Number(req.body?.sinceSeq || 0);

  if (!roomCode || !playerId) {
    return toError(res, 400, 'roomCode and playerId are required');
  }

  const room = rooms.get(roomCode);
  if (!room) {
    return toError(res, 404, 'room not found');
  }

  const player = room.players.get(playerId);
  if (!player) {
    return toError(res, 403, 'player not in room');
  }

  player.lastSeenMs = nowMs();
  room.updatedAt = nowMs();

  const messages = room.messages
    .filter((m) => m.seq > sinceSeq && m.senderId !== playerId)
    .slice(-200)
    .map((m) => ({ seq: m.seq, line: m.line }));

  return res.json({
    ok: true,
    remotePeerCode: getRemotePeerCode(room, playerId),
    remoteReady: getRemoteReady(room, playerId),
    nextSeq: room.nextSeq - 1,
    messages,
  });
});

app.get('/v1/multiplayer/health', (_req, res) => {
  pruneRooms();
  res.json({
    ok: true,
    service: 'boxincar-online-relay',
    rooms: rooms.size,
    now: nowMs(),
    roomIdleTtlMs: ROOM_IDLE_TTL_MS,
    maxMessagesPerRoom: MAX_MESSAGES_PER_ROOM,
  });
});

app.get('/', (_req, res) => {
  res.status(200).send('boxincar-online-relay:ok');
});

app.listen(PORT, () => {
  console.log(`[BoxinCar Relay] listening on :${PORT}`);
  console.log(`[BoxinCar Relay] CORS_ORIGINS=${CORS_ORIGINS}`);
  console.log(`[BoxinCar Relay] ROOM_IDLE_TTL_MS=${ROOM_IDLE_TTL_MS}`);
  console.log(`[BoxinCar Relay] MAX_MESSAGES_PER_ROOM=${MAX_MESSAGES_PER_ROOM}`);
});
