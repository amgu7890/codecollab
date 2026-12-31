import "dotenv/config";
import http from "node:http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { prisma } from "./lib/prisma";
import { authRouter } from "./routes/auth";
import { workspaceRouter } from "./routes/workspace";
import {
  attachYjsWebSocketServer,
  flushAllRooms,
  getPersistenceMetrics,
} from "./ws/yjsServer";

const app = express();
const PORT = Number(process.env.PORT) || 8080;
const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";

app.use(helmet());
app.use(
  cors({
    origin: CLIENT_URL,
    credentials: true,
  }),
);
app.use(express.json());
app.use(cookieParser());

app.get("/api/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.get("/api/metrics", (_req, res) => {
  res.status(200).json(getPersistenceMetrics());
});

app.use("/api/auth", authRouter);
app.use("/api/workspaces", workspaceRouter);

app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error("Unhandled Express error:", err);
    res.status(500).json({ message: err.message || "Internal server error" });
  },
);

const httpServer = http.createServer(app);
attachYjsWebSocketServer(httpServer);

httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`CodeCollab server listening on http://127.0.0.1:${PORT}`);
});

let shuttingDown = false;

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal} received — closing port ${PORT} & flushing dirty rooms...`);
  const forceExit = setTimeout(() => process.exit(0), 1000);
  forceExit.unref();
  httpServer.closeAllConnections();
  httpServer.close();
  await flushAllRooms();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
