import React from "react";
import { ExternalLink } from "lucide-react";
import { t } from "../i18n";

/** Numbered list of web search sources, with links that open in a new tab. */
export function SourcesList({ sources = [], title = null, className = "" }) {
  if (!sources?.length) return null;
  return (
    <div className={className}>
      <p className="mb-1.5 text-[11px] font-medium text-neutral-500">{title ?? t("sources.title")}</p>
      <ol className="space-y-1">
        {sources.map((src, i) => {
          // Document passages (OCR) have no web address: they show as text, not a link.
          const isDocument = String(src.uri || "").startsWith("doc:");
          const body = (
            <>
              <span className="shrink-0 text-neutral-400">[{src.index ?? i + 1}]</span>
              <span className="truncate">{src.title || src.domain || src.uri}</span>
              {src.domain && <span className="shrink-0 text-neutral-400">· {src.domain}</span>}
            </>
          );
          return (
            <li key={`${src.uri}-${i}`} className="text-[12px] leading-snug">
              {isDocument ? (
                <span className="inline-flex max-w-full items-center gap-1.5 text-neutral-600">{body}</span>
              ) : (
                <a
                  href={src.uri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-center gap-1.5 text-neutral-600 underline-offset-2 hover:text-neutral-900 hover:underline"
                >
                  {body}
                  <ExternalLink className="size-3 shrink-0 text-neutral-400" />
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
