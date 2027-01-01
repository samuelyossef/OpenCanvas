import React, { useState } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { t } from "../i18n";
import { citedPlace, readableExcerpt, sourceLetter } from "../lib/citationView.js";

const AVATARS = 4;

/**
 * Sources of an answer, folded behind a trigger: overlapping letter badges of the first sources, the count,
 * and a chevron. Opened, it lists them numbered; web pages open in a new tab, and passages of an attached
 * document open the original at the cited place (`onOpenPage`). `claimFor` gives the sentence that cites a source.
 */
export function SourcesList({ sources = [], className = "", onOpenPage = null, claimFor = () => "" }) {
  const [open, setOpen] = useState(false);
  if (!sources?.length) return null;
  const count = sources.length;

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="group inline-flex cursor-pointer items-center gap-2 rounded-full py-0.5 pr-1.5 text-[12px] text-neutral-600 hover:text-neutral-900"
      >
        <span className="flex items-center">
          {sources.slice(0, AVATARS).map((src, i) => (
            <span
              key={`${src.uri}-${i}`}
              className="-ml-1.5 first:ml-0 flex size-5 items-center justify-center rounded-full border border-white bg-neutral-200 text-[10px] font-medium text-neutral-600"
            >
              {sourceLetter(src)}
            </span>
          ))}
        </span>
        <span className="font-medium text-neutral-700 group-hover:underline underline-offset-2">
          {count === 1 ? t("sources.one") : t("sources.count", { n: count })}
        </span>
        <ChevronDown className={`size-3.5 text-neutral-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <ol className="mt-2 space-y-1.5">
          {sources.map((src, i) => {
            // Document passages (OCR) have no web address: they show as text, not a link.
            const isDocument = String(src.uri || "").startsWith("doc:");
            const label = src.title || src.domain || src.uri;
            const body = (
              <>
                <span className="w-4 shrink-0 text-right text-neutral-400">{src.index ?? i + 1}</span>
                <span className="flex size-4 shrink-0 items-center justify-center rounded bg-neutral-100 text-[9px] font-medium text-neutral-500">
                  {sourceLetter(src)}
                </span>
                <span className="min-w-0 truncate text-neutral-800">{label}</span>
                {src.domain && !isDocument && (
                  <span className="ml-auto shrink-0 pl-3 text-neutral-400">{src.domain}</span>
                )}
              </>
            );
            return (
              <li key={`${src.uri}-${i}`} className="text-[12px] leading-snug">
                {isDocument && onOpenPage ? (
                  // The source itself opens the original at the cited place, marked, as in the chat.
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenPage(citedPlace(src, claimFor(src)))}
                      className="flex w-full cursor-pointer items-center gap-2 text-left hover:text-neutral-900"
                    >
                      {body}
                      <ExternalLink className="size-3 shrink-0 text-neutral-400" />
                    </button>
                    {src.excerpt && (
                      <p className="mt-1 ml-6 rounded-lg bg-neutral-100/80 p-2 text-[12px] leading-relaxed text-neutral-700">
                        {src.quote || readableExcerpt(src.excerpt, claimFor(src))}
                      </p>
                    )}
                  </>
                ) : isDocument && src.excerpt ? (
                  <details className="group/src">
                    <summary className="flex cursor-pointer list-none items-center gap-2 hover:text-neutral-900">
                      {body}
                    </summary>
                    <p className="mt-1 rounded-lg bg-neutral-100/80 p-2 text-[12px] leading-relaxed text-neutral-700">
                      {src.quote || readableExcerpt(src.excerpt, claimFor(src))}
                    </p>
                  </details>
                ) : isDocument ? (
                  <span className="flex items-center gap-2">{body}</span>
                ) : (
                  <a
                    href={src.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 hover:text-neutral-900"
                  >
                    {body}
                    <ExternalLink className="size-3 shrink-0 text-neutral-400" />
                  </a>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
