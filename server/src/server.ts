import express from "express";
import { createServer } from "http";
// import { Server } from "socket.io";

import { WebSocketServer } from "ws";
// @ts-ignore
import { setupWSConnection } from "y-websocket/bin/utils";

const app = express();

const PORT = process.env.PORT || 3000;

app.get("/api/status", (req, res) => {
  res.status(200).json({
    status: "ok",
    message: "Server is healthy and ready to collaborate!",
  });
});

const httpServer = createServer(app);
// const io = new Server(httpServer, {
//   cors: {
//     origin: "http://localhost:5173",

//     methods: ["GET", "POST"],
//   },
// });

// io.on("connection", (socket) => {
//   console.log(`A new client has connected: ${socket.id}`);

//   socket.on("join-room", (roomId) => {
//     socket.join(roomId);
//     console.log(`Client ${socket.id} has joined room: ${roomId}`);
//   });

//   // socket.on("code-change", (payload) => {
//   //   const { roomId, code, language } = payload;
//   //   console.log(
//   //     `Received code change for language ${language} in room ${roomId}`,
//   //   );
//   //   socket.broadcast.to(roomId).emit("code-change", payload);
//   // });

//   socket.on("ydoc-update", (payload) => {
//     const { roomId, update } = payload;
//     console.log(`Relaying ydoc update for room : ${roomId}`);
//     socket.broadcast.to(roomId).emit("ydoc-update", update);
//   });
//   socket.on("ping", (data) => {
//     console.log(`Received ping from ${socket.id}. Sending Pong`);
//     socket.emit("pong");
//   });

//   socket.on("disconnect", () => {
//     console.log(`Client disconnected: ${socket.id}`);
//   });
// });

//    'noServer: true' means the HTTP server will handle upgrade requests,
//    and we can then pass them to our WebSocket server.
const wss = new WebSocketServer({ noServer: true });

// 2. This is the core of the y-websocket server setup.
//    We listen for the 'connection' event on our WebSocket server.
wss.on("connection", (ws, req) => {
  // The 'setupWSConnection' function from y-websocket does all the magic:
  // - It sets up message handlers to listen for Yjs updates.
  // - It manages room-based broadcasting.
  // - It handles initial document sync when a new client connects.
  // - It uses an in-memory store by default to persist document data.
  setupWSConnection(ws, req);
  console.log(`New Yjs client connected `);
});

// 3. We also need to handle the initial WebSocket handshake ('upgrade' request).
//    This tells our main HTTP server how to forward WebSocket traffic to our 'wss' instance.
httpServer.on("upgrade", (request, socket, head) => {
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit("connection", ws, request);
  });
});

httpServer.listen(PORT, () => {
  console.log("Server listening on PORT: ", PORT);
});
