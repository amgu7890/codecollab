import WebSocket, { type RawData } from "ws";
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";

const BASE_HTTP = process.env.BENCH_HTTP_URL || "http://127.0.0.1:8080";
const BASE_WS = process.env.BENCH_WS_URL || "ws://127.0.0.1:8080";
const NUM_CLIENTS = 25;
const EDITS_PER_CLIENT = 15;
const MESSAGE_SYNC = 0;

function extractSidCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) throw new Error("Missing Set-Cookie header");
  const match = setCookie.match(/sid=([^;]+)/);
  if (!match) throw new Error("Missing sid in Set-Cookie");
  return `sid=${match[1]}`;
}

interface SimClient {
  id: number;
  doc: Y.Doc;
  ws: WebSocket;
  synced: Promise<void>;
}

function connectYjsClient(
  id: number,
  workspaceId: string,
  cookie: string,
  onSyncReceive?: (receivedAt: number, text: string) => void,
): Promise<SimClient> {
  return new Promise((resolve, reject) => {
    const doc = new Y.Doc();
    const ws = new WebSocket(`${BASE_WS}/ws/${workspaceId}`, {
      headers: { Cookie: cookie },
    });

    let resolveSynced!: () => void;
    const synced = new Promise<void>((r) => {
      resolveSynced = r;
    });

    doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin === "remote") return;
      if (ws.readyState !== WebSocket.OPEN) return;

      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      ws.send(encoding.toUint8Array(encoder));
    });

    ws.on("open", () => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeSyncStep1(encoder, doc);
      ws.send(encoding.toUint8Array(encoder));
      resolve({ id, doc, ws, synced });
    });

    ws.on("message", (raw: RawData) => {
      const buf = Buffer.isBuffer(raw)
        ? raw
        : Array.isArray(raw)
          ? Buffer.concat(raw)
          : Buffer.from(raw);
      const decoder = decoding.createDecoder(new Uint8Array(buf));
      const msgType = decoding.readVarUint(decoder);
      if (msgType !== MESSAGE_SYNC) return;

      const replyEncoder = encoding.createEncoder();
      encoding.writeVarUint(replyEncoder, MESSAGE_SYNC);
      const syncType = syncProtocol.readSyncMessage(
        decoder,
        replyEncoder,
        doc,
        "remote",
      );

      if (encoding.length(replyEncoder) > 1 && ws.readyState === WebSocket.OPEN) {
        ws.send(encoding.toUint8Array(replyEncoder));
      }

      if (syncType === syncProtocol.messageYjsSyncStep2) {
        resolveSynced();
      }
      if (syncType === syncProtocol.messageYjsUpdate && onSyncReceive) {
        onSyncReceive(performance.now(), doc.getText("js").toString());
      }
    });

    ws.on("error", reject);
  });
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const uniqueEmail = `bench_${Date.now()}@codecollab.dev`;

  // 1. Register benchmark owner & create isolated workspace
  const regRes = await fetch(`${BASE_HTTP}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Bench Owner",
      email: uniqueEmail,
      password: "password123",
    }),
  });
  if (!regRes.ok) throw new Error(`Register failed: ${regRes.status}`);
  const cookie = extractSidCookie(regRes);

  const wsCreateRes = await fetch(`${BASE_HTTP}/api/workspaces`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify({ name: "25-Client Benchmark Room" }),
  });
  if (!wsCreateRes.ok) throw new Error(`Workspace create failed: ${wsCreateRes.status}`);
  const { workspace } = (await wsCreateRes.json()) as { workspace: { id: string } };
  const workspaceId = workspace.id;

  const beforeMetrics = (await (await fetch(`${BASE_HTTP}/api/metrics`)).json()) as {
    totalUpdatesReceived: number;
    totalDbWrites: number;
  };

  console.log(`\nSpawning ${NUM_CLIENTS} concurrent authenticated Yjs editors in room ${workspaceId}...`);

  // Track keystroke fan-out latency using client 0 as observer for tagged tokens
  const pendingTags = new Map<string, number>();
  const latenciesMs: number[] = [];

  const clients: SimClient[] = [];
  for (let i = 0; i < NUM_CLIENTS; i++) {
    const client = await connectYjsClient(
      i,
      workspaceId,
      cookie,
      i === 0
        ? (receivedAt, text) => {
            for (const [tag, sentAt] of pendingTags.entries()) {
              if (text.includes(tag)) {
                latenciesMs.push(receivedAt - sentAt);
                pendingTags.delete(tag);
              }
            }
          }
        : undefined,
    );
    clients.push(client);
  }
  await Promise.all(clients.map((c) => c.synced));
  console.log(`All ${NUM_CLIENTS} clients connected & synced.`);

  // 2. Concurrent editing across all 25 editors
  const editTasks = clients.map(async (client) => {
    const yJs = client.doc.getText("js");
    for (let step = 0; step < EDITS_PER_CLIENT; step++) {
      await sleep(Math.floor(Math.random() * 60) + 15);
      const token = `[c${client.id}:${step}]`;
      if (client.id !== 0) {
        pendingTags.set(token, performance.now());
      }
      // Insert at varied positions to force real concurrent CRDT interleaving
      const insertPos = Math.min(yJs.length, Math.floor(Math.random() * (yJs.length + 1)));
      yJs.insert(insertPos, token);
    }
  });

  await Promise.all(editTasks);
  await sleep(500); // allow final in-flight WS frames to settle

  // 3. Assert 0 merge conflicts (all 25 Y.Docs byte-identical)
  const canonicalText = clients[0].doc.getText("js").toString();
  let mismatches = 0;
  for (const client of clients) {
    if (client.doc.getText("js").toString() !== canonicalText) {
      mismatches++;
    }
  }

  // 4. Close all 25 clients -> triggers immediate empty-room flush & eviction
  for (const client of clients) {
    client.ws.close();
  }
  await sleep(600);

  // 5. Measure DB write reduction
  const afterMetrics = (await (await fetch(`${BASE_HTTP}/api/metrics`)).json()) as {
    totalUpdatesReceived: number;
    totalDbWrites: number;
  };
  const updatesDelta = afterMetrics.totalUpdatesReceived - beforeMetrics.totalUpdatesReceived;
  const dbWritesDelta = afterMetrics.totalDbWrites - beforeMetrics.totalDbWrites;
  const writeReductionPct =
    updatesDelta > 0 ? ((1 - dbWritesDelta / updatesDelta) * 100).toFixed(1) : "0";

  // 6. Reconnect fresh client #26 after eviction -> verify Postgres BYTEA recovery
  const recoveryClient = await connectYjsClient(999, workspaceId, cookie);
  await recoveryClient.synced;
  const recoveredText = recoveryClient.doc.getText("js").toString();
  const recoveryOk = recoveredText === canonicalText;
  recoveryClient.ws.close();

  latenciesMs.sort((a, b) => a - b);
  const medianLatency = latenciesMs[Math.floor(latenciesMs.length * 0.5)] ?? 0;
  const p95Latency = latenciesMs[Math.floor(latenciesMs.length * 0.95)] ?? 0;

  console.log("\n================ BENCHMARK RESULTS ================");
  console.log(`Concurrent editors:       ${NUM_CLIENTS}`);
  console.log(`Total edits applied:      ${updatesDelta}`);
  console.log(`Median sync latency:      ${medianLatency.toFixed(2)} ms`);
  console.log(`p95 sync latency:         ${p95Latency.toFixed(2)} ms`);
  console.log(`Merge conflicts:          ${mismatches} (all ${NUM_CLIENTS} docs ${mismatches === 0 ? "IDENTICAL" : "MISMATCHED"})`);
  console.log(`PostgreSQL writes:        ${dbWritesDelta} (vs ${updatesDelta} un-debounced -> ${writeReductionPct}% reduction)`);
  console.log(`Reconnect BYTEA recovery: ${recoveryOk ? "PASS (exact match)" : "FAIL"}`);
  console.log("===================================================\n");
}

main().catch((err) => {
  console.error("Benchmark failed:", err);
  process.exit(1);
});
