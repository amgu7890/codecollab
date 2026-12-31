import { useEffect, useState } from "react";
import MonacoEditor, { type OnMount } from "@monaco-editor/react";
import { MonacoBinding } from "y-monaco";
import type { editor as MonacoEditorNS } from "monaco-editor";
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";

interface EditorProps {
  language: string;
  yText: Y.Text;
  awareness: Awareness;
}

const Editor = ({ language, yText, awareness }: EditorProps) => {
  const [editorInstance, setEditorInstance] =
    useState<MonacoEditorNS.IStandaloneCodeEditor | null>(null);

  const handleMount: OnMount = (editor) => {
    setEditorInstance(editor);
  };

  useEffect(() => {
    if (!editorInstance) return;
    const model = editorInstance.getModel();
    if (!model) return;

    const binding = new MonacoBinding(
      yText,
      model,
      new Set([editorInstance]),
      awareness,
    );

    return () => {
      binding.destroy();
    };
  }, [editorInstance, yText, awareness]);

  return (
    <MonacoEditor
      height="100%"
      language={language}
      onMount={handleMount}
      theme="vs-dark"
      options={{
        selectOnLineNumbers: true,
        wordWrap: "on",
        minimap: {
          enabled: false,
        },
        fontSize: 14,
        scrollBeyondLastLine: false,
        readOnly: false,
      }}
    />
  );
};

export default Editor;
