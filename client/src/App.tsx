import Layout from "./components/Layout";
import Header from "./components/Header";
import React, { useEffect, useState } from "react";
import socket from "./socket";

function App() {
  useEffect(() => {
    const onConnect = () => {
      console.log("Connected to the webSocket server!");

      console.log("sending ping to the server...");
      socket.emit('ping');
    };

    const onDisconnect = () => {
      console.log("Disconnected from the webSocket server.");
    };

    const onPong = () => {
      console.log("Received pong from the server");
    };
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("pong", onPong);
    socket.connect();

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("pong", onPong);
      socket.disconnect();
    };
  }, []);
  return (
    <div className="min-h-screen bg-gray-900 text-white flex flex-col">
      <Header></Header>

      <div className="flex-1">
        <Layout />
      </div>
    </div>
  );
}

export default App;
