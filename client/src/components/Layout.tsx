// import React, { useState, useEffect, useRef } from "react";
import React, { useEffect, useState } from "react";
import { Panel, Group, Separator } from "react-resizable-panels";
import * as Y from "yjs";
import { CodeXml, Shell, Braces, Play } from "lucide-react";
import Editor from "./Editor";
import Preview from "./Preview";
import socket from "../socket";
import { ydoc, yHtml, yCss, yJs } from "../y-doc";
import { WebsocketProvider } from "y-websocket";
import { getRandomUser } from "../utils/helpers";

const ResizeHandle = ({ withHandle = false }) => {
  return (
    <Separator className="w-2 bg-gray-800/50 flex items-center justify-center relative hover:bg-sky-500/80 transition-colors">
      {withHandle && <div className="w-1 h-8 bg-gray-600 rounded-full" />}
    </Separator>
  );
};
const Layout = () => {
  const [htmlPreview, setHtmlPreview] = useState("");
  const [cssPreview, setCssPreview] = useState("");
  const [jsPreview, setJsPreview] = useState("");

  const [provider, setProvider] = useState<WebsocketProvider | null>(null);

  // const isUpdatingFromSocket = useRef(false);

  const ROOM_ID = "testProjectId";

  useEffect(() => {
    // --- THIS IS THE ENTIRE CLIENT-SIDE SYNC LOGIC ---
    // Instantiate the WebsocketProvider.
    // Parameters:
    // 1. The server URL (using the 'ws://' or 'wss://' protocol).
    // 2. The room name (our ROOM_ID).
    // 3. The Y.Doc to be synced.
    const yjsProvider = new WebsocketProvider(
      "ws://localhost:8080",
      ROOM_ID,
      ydoc,
    );

    setProvider(yjsProvider);

    const user = getRandomUser();
    yjsProvider.awareness.setLocalStateField("user", {
      name: user.name,
      color: user.color,
    });

    console.log(`👤 Joined as ${user.name}`);
    // --- RE-ENABLING THE LIVE PREVIEW ---
    // We create observer functions that update our React state whenever the
    // corresponding Y.Text type changes.
    const htmlObserver = () => setHtmlPreview(yHtml.toString());
    const cssObserver = () => setCssPreview(yCss.toString());
    const jsObserver = () => setJsPreview(yJs.toString());

    yHtml.observe(htmlObserver);
    yCss.observe(cssObserver);
    yJs.observe(jsObserver);

    return () => {
      // Destroy the provider, which disconnects from the server.
      yjsProvider.destroy();
      // Unsubscribe the observers to prevent memory leaks.
      yHtml.unobserve(htmlObserver);
      yCss.unobserve(cssObserver);
      yJs.unobserve(jsObserver);
    };
  }, []);

  return (
    <Group
      orientation="vertical"
      className="min-h-screen bg-gray-800 text-white"
    >
      {/* Top Panel containing the three code editors */}
      <Panel defaultSize="55" minSize="25">
        <Group orientation="horizontal">
          {/* HTML Editor Panel */}
          <Panel defaultSize="33" minSize="15">
            <div className="flex flex-col h-full bg-gray-900">
              {/* Panel Header*/}
              <div className="flex items-center gap-2 px-3 py-2 bg-gray-800 border-b border-gray-700">
                <CodeXml className="text-red-500" size={18} />
                <h2 className="text-sm font-medium text-gray-300">HTML</h2>
              </div>
              {/* Content Area - where the editor will go */}
              <div className="grow p-1">
                <Editor
                  language="html"
                  yText={yHtml}
                  awareness={provider?.awareness}
                ></Editor>
              </div>
            </div>
          </Panel>
          <ResizeHandle withHandle={true} />

          {/* CSS Editor Panel */}
          <Panel defaultSize="33" minSize="15">
            <div className="flex flex-col h-full bg-gray-900">
              {/* Panel Header */}
              <div className="flex items-center gap-2 px-3 py-2 bg-gray-800 border-b border-gray-700">
                <Shell className="text-blue-500" size={18} />
                <h2 className="text-sm font-medium text-gray-300">CSS</h2>
              </div>
              {/* Content Area */}
              <div className="grow p-1">
                <Editor
                  language="css"
                  yText={yCss}
                  awareness={provider?.awareness}
                />
              </div>
            </div>
          </Panel>

          <ResizeHandle withHandle={true} />

          {/* JavaScript Editor Panel */}
          <Panel defaultSize="33" minSize="15">
            <div className="flex flex-col h-full bg-gray-900">
              {/* Panel Header */}
              <div className="flex items-center gap-2 px-3 py-2 bg-gray-800 border-b border-gray-700">
                <Braces className="text-yellow-500" size={18}></Braces>
                <h2 className="text-sm font-medium text-gray-300">
                  JavaScript
                </h2>
              </div>

              {/* Content Area */}
              <div className="grow p-1">
                <Editor
                  language="javascript"
                  yText={yJs}
                  awareness={provider?.awareness}
                />
              </div>
            </div>
          </Panel>
        </Group>
      </Panel>
      <Separator className="h-2 bg-gray-800/50 flex items-center justify-center relative hover:bg-sky-500/80 transition-colors">
        <div className="w-12 h-1 bg-gray-600 rounded-full" />
      </Separator>

      {/* Bottom Panel containing the live preview */}
      <Panel defaultSize="45" minSize="20">
        <div className="flex flex-col h-full">
          {/* Preview Header */}

          <div className="flex items-center gap-2 px-3 py-2 bg-gray-800 border-b border-gray-700">
            <Play className="text-green-500 " size={18}></Play>
            <h2 className="text-sm font-medium text-gray-300">Preview</h2>
          </div>

          <Preview
            htmlCode={htmlPreview}
            cssCode={cssPreview}
            jsCode={jsPreview}
          ></Preview>
        </div>
      </Panel>
    </Group>
  );
};

export default Layout;
