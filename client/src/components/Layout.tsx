import { useEffect, useState } from "react";
import { Panel, Group, Separator } from "react-resizable-panels";
import { CodeXml, Shell, Braces, Play } from "lucide-react";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import type { Awareness } from "y-protocols/awareness";
import Editor from "./Editor";
import Preview from "./Preview";
import { getRandomUser } from "../utils/helpers";

const ResizeHandle = ({ withHandle = false }) => {
  return (
    <Separator className="w-2 bg-gray-800/50 flex items-center justify-center relative hover:bg-sky-500/80 transition-colors">
      {withHandle && <div className="w-1 h-8 bg-gray-600 rounded-full" />}
    </Separator>
  );
};

interface LayoutProps {
  workspaceId: string;
  userName: string;
}

const Layout = ({ workspaceId, userName }: LayoutProps) => {
  const [htmlCode, setHtmlCode] = useState("");
  const [cssCode, setCssCode] = useState("");
  const [jsCode, setJsCode] = useState("");
  const [collab, setCollab] = useState<{
    yHtml: Y.Text;
    yCss: Y.Text;
    yJs: Y.Text;
    awareness: Awareness;
  } | null>(null);

  useEffect(() => {
    const ydoc = new Y.Doc();
    const yHtml = ydoc.getText("html");
    const yCss = ydoc.getText("css");
    const yJs = ydoc.getText("js");

    const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const provider = new WebsocketProvider(
      `${wsProtocol}//${window.location.host}/ws`,
      workspaceId,
      ydoc,
      { disableBc: true },
    );

    provider.awareness.setLocalStateField("user", {
      name: userName,
      color: getRandomUser().color,
    });

    const syncHtml = () => setHtmlCode(yHtml.toString());
    const syncCss = () => setCssCode(yCss.toString());
    const syncJs = () => setJsCode(yJs.toString());

    yHtml.observe(syncHtml);
    yCss.observe(syncCss);
    yJs.observe(syncJs);
    setCollab({ yHtml, yCss, yJs, awareness: provider.awareness });

    return () => {
      yHtml.unobserve(syncHtml);
      yCss.unobserve(syncCss);
      yJs.unobserve(syncJs);
      provider.destroy();
      ydoc.destroy();
      setCollab(null);
    };
  }, [workspaceId, userName]);

  return (
    <Group orientation="vertical" className="h-full bg-gray-800 text-white">
      {/* Top Panel containing the three code editors */}
      <Panel defaultSize="55" minSize="25">
        <Group orientation="horizontal" className="h-full">
          {/* HTML Editor Panel */}
          <Panel defaultSize="33" minSize="15">
            <div className="flex flex-col h-full bg-gray-900">
              <div className="flex items-center gap-2 px-3 py-2 bg-gray-800 border-b border-gray-700">
                <CodeXml className="text-red-500" size={18} />
                <h2 className="text-sm font-medium text-gray-300">HTML</h2>
              </div>
              <div className="flex-1 min-h-0 p-1">
                {collab && (
                  <Editor
                    language="html"
                    yText={collab.yHtml}
                    awareness={collab.awareness}
                  />
                )}
              </div>
            </div>
          </Panel>
          <ResizeHandle withHandle={true} />

          {/* CSS Editor Panel */}
          <Panel defaultSize="33" minSize="15">
            <div className="flex flex-col h-full bg-gray-900">
              <div className="flex items-center gap-2 px-3 py-2 bg-gray-800 border-b border-gray-700">
                <Shell className="text-blue-500" size={18} />
                <h2 className="text-sm font-medium text-gray-300">CSS</h2>
              </div>
              <div className="flex-1 min-h-0 p-1">
                {collab && (
                  <Editor
                    language="css"
                    yText={collab.yCss}
                    awareness={collab.awareness}
                  />
                )}
              </div>
            </div>
          </Panel>

          <ResizeHandle withHandle={true} />

          {/* JavaScript Editor Panel */}
          <Panel defaultSize="33" minSize="15">
            <div className="flex flex-col h-full bg-gray-900">
              <div className="flex items-center gap-2 px-3 py-2 bg-gray-800 border-b border-gray-700">
                <Braces className="text-yellow-500" size={18} />
                <h2 className="text-sm font-medium text-gray-300">
                  JavaScript
                </h2>
              </div>
              <div className="flex-1 min-h-0 p-1">
                {collab && (
                  <Editor
                    language="javascript"
                    yText={collab.yJs}
                    awareness={collab.awareness}
                  />
                )}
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
          <div className="flex items-center gap-2 px-3 py-2 bg-gray-800 border-b border-gray-700">
            <Play className="text-green-500 " size={18} />
            <h2 className="text-sm font-medium text-gray-300">Preview</h2>
          </div>

          <Preview htmlCode={htmlCode} cssCode={cssCode} jsCode={jsCode} />
        </div>
      </Panel>
    </Group>
  );
};

export default Layout;
