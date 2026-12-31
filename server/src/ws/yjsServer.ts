import type { IncomingMessage, Server as HttpServer } from "node:http";
import { WebSocketServer, WebSocket, type RawData } from "ws";

import { getUserFromSessionId } from "../middleware/auth";
import { canAccessWorkspace } from "../routes/workspace";

import * as Y from "yjs";
import { prisma } from "../lib/prisma";

import * as syncProtocol from "y-protocols/sync";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import * as awarenessProtocol from "y-protocols/awareness";

const MESSAGE_AWARENESS = 1;
const MESSAGE_SYNC = 0;
const SAVE_DEBOUNCE_MS = 1500;
const SAVE_MAX_WAIT_MS = 5000;

let totalUpdatesReceived = 0;
let totalDbWrites = 0;

function getCookie(cookieHeader: string | undefined, name: string) {
  if (!cookieHeader) {
    return undefined;
  }

  const pairs = cookieHeader.split(";");
  const prefix = name + "=";

  for (const pair of pairs) {
    const trimmed = pair.trim();
    if (trimmed.startsWith(prefix)) {
      return trimmed.slice(prefix.length);
    }
  }

  return undefined;
}

function extractWorkspaceId(url: string | undefined): string | null {
  if (!url) return null;

  const path = url.split("?")[0];
  if (!path.startsWith("/ws/")) return null;

  const workspaceId = path.slice("/ws/".length);
  if (!workspaceId || workspaceId.includes("/")) return null;

  return workspaceId;
}

interface Room {
  workspaceId: string;
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  clients: Map<WebSocket, Set<number>>;
  loadPromise: Promise<void>;
  lastActivityAt: Date;
  dirty: boolean;
  isSaving: boolean;
  debounceTimer: NodeJS.Timeout | null;
  maxWaitTimer: NodeJS.Timeout | null;
}

const rooms = new Map<string, Room>();

async function flushSave(room: Room) {
  if (room.debounceTimer) {
    clearTimeout(room.debounceTimer);
    room.debounceTimer = null;
  }
  if (room.maxWaitTimer) {
    clearTimeout(room.maxWaitTimer);
    room.maxWaitTimer = null;
  }

  if (!room.dirty || room.isSaving) return;

  room.isSaving = true;
  room.dirty = false;
  let saveFailed = false;

  try {
    const snapshot = Y.encodeStateAsUpdate(room.doc);
    await prisma.workspace.update({
      where: { id: room.workspaceId },
      data: { ydocSnapshot: Buffer.from(snapshot) },
    });
    totalDbWrites++;
  } catch (err) {
    saveFailed = true;
    room.dirty = true;
    console.error("Failed to save Yjs snapshot:", err);
  } finally {
    room.isSaving = false;
    if (room.dirty && !saveFailed) {
      void flushSave(room);
    }
  }
}

function scheduleSave(room: Room) {
  room.dirty = true;

  if (room.debounceTimer) {
    clearTimeout(room.debounceTimer);
  }
  room.debounceTimer = setTimeout(() => {
    void flushSave(room);
  }, SAVE_DEBOUNCE_MS);

  if (!room.maxWaitTimer) {
    room.maxWaitTimer = setTimeout(() => {
      void flushSave(room);
    }, SAVE_MAX_WAIT_MS);
  }
}

async function getOrLoadRoom(workspaceId: string): Promise<Room> {
  const existing = rooms.get(workspaceId);
  if (existing) {
    await existing.loadPromise;
    return existing;
  }

  const doc = new Y.Doc();
  const awareness = new awarenessProtocol.Awareness(doc);
  awareness.setLocalState(null);
  const loadPromise = prisma.workspace
    .findUnique({ where: { id: workspaceId }, select: { ydocSnapshot: true } })
    .then((workspace) => {
      if (workspace?.ydocSnapshot) {
        Y.applyUpdate(doc, new Uint8Array(workspace.ydocSnapshot));
      }
    });

  const room: Room = {
    workspaceId,
    doc,
    awareness,
    clients: new Map(),
    loadPromise,
    lastActivityAt: new Date(),
    dirty: false,
    isSaving: false,
    debounceTimer: null,
    maxWaitTimer: null,
  };

  doc.on("update", (update: Uint8Array, origin: unknown) => {
    if (!(origin instanceof WebSocket)) return;

    room.lastActivityAt = new Date();
    totalUpdatesReceived++;
    scheduleSave(room);

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    const message = encoding.toUint8Array(encoder);

    for (const client of room.clients.keys()) {
      if (client !== origin && client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  });

  awareness.on(
    "update",
    (
      {
        added,
        updated,
        removed,
      }: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown,
    ) => {
      if (origin instanceof WebSocket) {
        const controlledIds = room.clients.get(origin);
        if (controlledIds) {
          for (const id of added) controlledIds.add(id);
          for (const id of removed) controlledIds.delete(id);
        }
      }

      const changedIds = [...added, ...updated, ...removed];
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(awareness, changedIds),
      );
      const message = encoding.toUint8Array(encoder);

      for (const client of room.clients.keys()) {
        if (client.readyState === WebSocket.OPEN && client !== origin) {
          client.send(message);
        }
      }
    },
  );

  rooms.set(workspaceId, room);
  await loadPromise;
  return room;
}

function handleSyncMessage(
  room: Room,
  ws: WebSocket,
  decoder: decoding.Decoder,
) {
  const replyEncoder = encoding.createEncoder();
  encoding.writeVarUint(replyEncoder, MESSAGE_SYNC);

  syncProtocol.readSyncMessage(decoder, replyEncoder, room.doc, ws);

  if (encoding.length(replyEncoder) > 1 && ws.readyState === WebSocket.OPEN) {
    ws.send(encoding.toUint8Array(replyEncoder));
  }
}

async function handleConnection(ws: WebSocket, workspaceId: string) {
  const earlyMessages: RawData[] = [];
  let loadedRoom: Room | null = null;

  const processMessage = (targetRoom: Room, raw: RawData) => {
    const buf = Buffer.isBuffer(raw)
      ? raw
      : Array.isArray(raw)
        ? Buffer.concat(raw)
        : Buffer.from(raw);
    const decoder = decoding.createDecoder(new Uint8Array(buf));
    const messageType = decoding.readVarUint(decoder);

    if (messageType === MESSAGE_SYNC) {
      handleSyncMessage(targetRoom, ws, decoder);
    } else if (messageType === MESSAGE_AWARENESS) {
      awarenessProtocol.applyAwarenessUpdate(
        targetRoom.awareness,
        decoding.readVarUint8Array(decoder),
        ws,
      );
    }
  };

  ws.on("error", (err) => {
    console.error("WS socket error:", err);
  });

  ws.on("message", (raw: RawData) => {
    try {
      if (!loadedRoom) {
        earlyMessages.push(raw);
        return;
      }
      processMessage(loadedRoom, raw);
    } catch (err) {
      console.error("WS message error:", err);
    }
  });

  const room = await getOrLoadRoom(workspaceId);
  if (ws.readyState !== WebSocket.OPEN) return;

  loadedRoom = room;
  room.clients.set(ws, new Set());
  room.lastActivityAt = new Date();

  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, MESSAGE_SYNC);
  syncProtocol.writeSyncStep1(encoder, room.doc);
  const existingStates = room.awareness.getStates();
  if (existingStates.size > 0) {
    const awarenessEncoder = encoding.createEncoder();
    encoding.writeVarUint(awarenessEncoder, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(
      awarenessEncoder,
      awarenessProtocol.encodeAwarenessUpdate(
        room.awareness,
        Array.from(existingStates.keys()),
      ),
    );
    ws.send(encoding.toUint8Array(awarenessEncoder));
  }
  ws.send(encoding.toUint8Array(encoder));

  for (const raw of earlyMessages) {
    processMessage(room, raw);
  }
  earlyMessages.length = 0;

  ws.on("close", async () => {
    const controlledIds = room.clients.get(ws);
    room.clients.delete(ws);

    if (controlledIds && controlledIds.size > 0) {
      awarenessProtocol.removeAwarenessStates(
        room.awareness,
        Array.from(controlledIds),
        null,
      );
    }

    if (room.clients.size === 0) {
      await flushSave(room);
      if (room.clients.size === 0) {
        room.awareness.destroy();
        room.doc.destroy();
        rooms.delete(room.workspaceId);
      }
    }
  });
}

export function getRoomActivity(workspaceId: string) {
  const room = rooms.get(workspaceId);
  return {
    activeUsers: room ? room.clients.size : 0,
    lastActivityAt: room ? room.lastActivityAt : null,
  };
}

export async function forceSaveRoom(workspaceId: string) {
  const room = rooms.get(workspaceId);
  if (room) {
    await flushSave(room);
  }
}

export async function flushAllRooms() {
  await Promise.all(Array.from(rooms.values()).map((room) => flushSave(room)));
}

export function getPersistenceMetrics() {
  return { totalUpdatesReceived, totalDbWrites };
}

export function attachYjsWebSocketServer(httpServer: HttpServer) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", async (req: IncomingMessage, tcpSocket, head) => {
    tcpSocket.on("error", (err) => {
      console.error("Upgrade TCP socket error:", err);
    });
    try {
      const workspaceId = extractWorkspaceId(req.url);
      if (!workspaceId) {
        tcpSocket.write("HTTP/1.1 404 Not Found\r\n\r\n");
        tcpSocket.destroy();
        return;
      }

      const sid = getCookie(req.headers.cookie, "sid");
      const user = await getUserFromSessionId(sid);
      if (!user) {
        tcpSocket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        tcpSocket.destroy();
        return;
      }

      const allowed = await canAccessWorkspace(workspaceId, user.id);
      if (!allowed) {
        tcpSocket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
        tcpSocket.destroy();
        return;
      }

      wss.handleUpgrade(req, tcpSocket, head, (ws: WebSocket) => {
        console.log(`WS connected: ${user.name} -> ${workspaceId}`);
        void handleConnection(ws, workspaceId);
      });
    } catch (err) {
      console.error("WS upgrade error:", err);
      tcpSocket.write("HTTP/1.1 500 Internal Server Error\r\n\r\n");
      tcpSocket.destroy();
    }
  });
}
