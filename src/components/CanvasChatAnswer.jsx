// An answer of the Canvas chat, with the same citations as the normal chat: a click on a numbered source or a
// document mark opens the original at the cited place, and the sources are listed under the answer.
import React, { useMemo } from "react";

import { InlineFormattedText } from "./ui";
import { CitationProvider } from "./Citation.jsx";
import { SourcesList } from "./SourcesList";
import { claimForSource, withDocumentCitations } from "../lib/citationView.js";

export function CanvasChatAnswer({ text, sources = [], documentKey = null, onOpenOriginal = null }) {
  const cited = useMemo(() => withDocumentCitations(text, sources || []), [text, sources]);
  const openPage = useMemo(
    () =>
      onOpenOriginal && documentKey
        ? ({ fileName, page, quote, claim }) => onOpenOriginal({ documentKey, fileName, page, quote, claim })
        : null,
    [documentKey, onOpenOriginal]
  );

  return (
    <>
      <CitationProvider sources={cited} onOpenPage={openPage}>
        <InlineFormattedText text={text} />
      </CitationProvider>
      {cited.length > 0 && (
        <div className="mt-2">
          <SourcesList
            sources={cited}
            onOpenPage={openPage}
            claimFor={(source) => claimForSource(text, cited, source)}
          />
        </div>
      )}
    </>
  );
}
