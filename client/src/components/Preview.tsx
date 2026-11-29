import React from "react";
import { useState, useEffect } from "react";

const Preview = ({
  htmlCode,
  cssCode,
  jsCode,
}: {
  htmlCode: string;
  cssCode: string;
  jsCode: string;
}) => {
  const [srcDoc, setSrcDoc] = useState("");
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      const srcDocContent = `
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>${cssCode}</style>
         </head>
      <body>
        ${htmlCode}
     <script>${jsCode}</script>
     </body>
    </html>
    `;

      setSrcDoc(srcDocContent);
    }, 500);

    return () => clearTimeout(timeoutId);
  }, [htmlCode, cssCode, jsCode]);

  return (
    <iframe
      title="Live Preview"
      className="w-full h-full bg-white"
      sandbox="allow-scripts"
      srcDoc={srcDoc}
    ></iframe>
  );
};

export default Preview;
