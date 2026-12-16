import { useMemo } from "react";

import { replaceChatBlock, splitChatContent } from "../lib/dataParsers.js";
import { DataChartBlockView, DataTableBlockView } from "./DataElements.jsx";
import { FormattedText } from "./ui";

/**
 * Canvas document with editable tables and charts, in the same look as the chat.
 * Each edit rewrites only the changed block in the Markdown and calls onContentChange.
 */
export default function CanvasRichDocument({ content = "", onContentChange }) {
  const segments = useMemo(() => splitChatContent(content), [content]);
  const hasBlocks = segments.some((seg) => seg.type !== "text");

  if (!hasBlocks) return <FormattedText text={content} />;

  let blockIndex = -1;
  return (
    <div className="space-y-1">
      {segments.map((seg, idx) => {
        if (seg.type === "text") {
          return <FormattedText key={idx} text={seg.text} />;
        }
        blockIndex += 1;
        const current = blockIndex;

        if (seg.type === "table") {
          return (
            <DataTableBlockView
              key={idx}
              headers={seg.table.headers}
              rows={seg.table.rows}
              alignments={seg.table.alignments}
              onChange={(next) =>
                onContentChange?.(replaceChatBlock(content, current, { type: "table", ...next }))
              }
            />
          );
        }

        return (
          <DataChartBlockView
            key={idx}
            config={seg.config}
            onChange={(config) =>
              onContentChange?.(replaceChatBlock(content, current, { type: "chart", config }))
            }
          />
        );
      })}
    </div>
  );
}
