import React, { useRef, useEffect } from "react";
import { Doc } from "yjs";
import MonacoEditor from "@monaco-editor/react";
import { MonacoBinding } from "y-monaco";

const Editor = ({
  language,
  yText,
  awareness,
}: {
  language: string;
  yText: any;
  awareness: any;
}) => {
  const bindingRef = useRef<any>(null);

  const handleEditorDidMount = (editor: any) => {
    // 1. Create the binding immediately when the editor is ready

    bindingRef.current = new MonacoBinding(
      yText,
      editor.getModel(),
      new Set([editor]), // Passes the editor instance properly
      awareness,
    );
    console.log(
      `✅ Monaco editor bound to Yjs text type for language: ${language}`,
    );
  };

  useEffect(() => {
    return () => {
      if (bindingRef.current) {
        bindingRef.current.destroy();
        console.log(`🧹 Monaco binding destroyed for language: ${language}`);
      }
    };
  }, [language]);
  return (
    <MonacoEditor
      height="100%"
      language={language}
      onMount={handleEditorDidMount}
      theme="vs-dark"
      options={{
        selectOnLineNumbers: true, // Select the whole line when clicking on the line number
        wordWrap: "on", // Automatically wrap lines that are too long
        minimap: {
          enabled: false, // We don't need the minimap for this project layout
        },
        fontSize: 14,
        scrollBeyondLastLine: false,
        readOnly: false,
      }}
    ></MonacoEditor>
  );
};

export default Editor;
