// Numbered reference with a source card. Adapted from chatcn (https://chatcn.dev) to this app: plain
// JavaScript, translated labels, and sources that are pages of an attached document instead of a URL.
// Its colors and sizes are the --chatcn-* variables in src/index.css.
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { PreviewCard } from "@base-ui/react/preview-card";

import { t } from "../i18n";
import { cn } from "../lib/utils";
import { citedPlace, claimBefore, describeSource, shownPassage, splitCitations } from "../lib/citationView.js";
import { citationState } from "../lib/citationCheck.js";

const NO_CITATIONS = { sources: [], checks: null, onOpenPage: null };
const CitationContext = createContext(NO_CITATIONS);

/** Sources that the [n] and [file, page] marks of the text inside refer to. `checks` is null until they are judged. */
export function CitationProvider({ sources, checks = null, onOpenPage = null, children }) {
  const value = useMemo(() => ({ sources: sources ?? [], checks, onOpenPage }), [sources, checks, onOpenPage]);
  return <CitationContext.Provider value={value}>{children}</CitationContext.Provider>;
}

function useCoarsePointer() {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const update = () => setCoarse(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return coarse;
}

function Icon({ paths, className }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

const EXTERNAL_LINK = [
  "M10.5 6.5h-4a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-4",
  "M14.5 3.5H18A2.5 2.5 0 0 1 20.5 6v3.5",
  "m10.5 13.5 6.46-6.46",
];
const COPY = [
  "M11.5 9h7a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 9 18.5v-7A2.5 2.5 0 0 1 11.5 9",
  "M6 15h-.5A2.5 2.5 0 0 1 3 12.5v-7A2.5 2.5 0 0 1 5.5 3h7A2.5 2.5 0 0 1 15 5.5V6",
];
const CHECK = ["m4.5 12.75 3.23 3.23a2.5 2.5 0 0 0 3.54 0l8.48-8.48"];

const BUTTON = cn(
  "chatcn-focus inline-flex h-6 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-(--chatcn-radius-sm) font-medium whitespace-nowrap select-none",
  "text-(color:--chatcn-fg-muted) hover:bg-(color:--chatcn-fill-hover) hover:text-(color:--chatcn-fg)",
  "ease-(--chatcn-ease-standard) transition-[background-color,color,scale] duration-150 active:duration-100",
  "[&_svg]:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0"
);
const TEXT_BUTTON = cn(BUTTON, "me-auto px-2 text-[0.75rem]/[1rem] active:scale-(--chatcn-press-scale)");

/** Copy swaps to a check with a 150 ms crossfade, holds for 1.5 s and announces itself. */
function CopyButton({ value, label }) {
  // A counter, not a flag: copying again while the check shows restarts the 1.5 s hold.
  const [copies, setCopies] = useState(0);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copies) return undefined;
    setCopied(true);
    const id = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(id);
  }, [copies]);

  const layer = (shown) =>
    cn(
      "ease-(--chatcn-ease-out) absolute transition-[opacity,scale,filter] duration-150",
      "motion-reduce:scale-100 motion-reduce:blur-none motion-reduce:transition-opacity",
      shown ? "scale-100 opacity-100" : "scale-75 opacity-0 blur-[2px]"
    );
  return (
    <button
      type="button"
      aria-label={copied ? t("citation.copied") : label}
      onClick={() => {
        navigator.clipboard
          ?.writeText(value)
          .then(() => setCopies((n) => n + 1))
          // Clipboard access can be denied (insecure context, permissions). Stay quiet and unchanged.
          .catch(() => {});
      }}
      className={cn(BUTTON, "relative w-6 active:scale-(--chatcn-press-scale-icon)")}
    >
      <Icon paths={COPY} className={layer(!copied)} />
      <Icon paths={CHECK} className={layer(copied)} />
      <span aria-live="polite" className="sr-only">
        {copied ? t("citation.copied") : ""}
      </span>
    </button>
  );
}

/** Splits the snippet around the quote so the supporting passage can be highlighted. */
function highlight(snippet, quote) {
  const at = quote ? snippet.indexOf(quote) : -1;
  if (at < 0) return snippet;
  return (
    <>
      {snippet.slice(0, at)}
      <mark className="rounded-(--chatcn-radius-xs) bg-(color:--chatcn-fill-active) box-decoration-clone px-0.5 py-px text-(color:--chatcn-fg)">
        {quote}
      </mark>
      {snippet.slice(at + quote.length)}
    </>
  );
}

/**
 * An inline numbered source. Hover or focus opens a card with the site or file, the title and the
 * supporting passage highlighted. On touch, the first tap opens the card instead of leaving the page.
 */
export function Citation({ source, claim = "", check = null, onOpenPage = null }) {
  const [open, setOpen] = useState(false);
  const coarse = useCoarsePointer();
  const info = describeSource(source);
  const { snippet, quote } = useMemo(
    () => (open ? shownPassage(source, claim) : { snippet: "", quote: "" }),
    [open, source, claim]
  );

  const site = info.isDocument ? info.fileName : info.domain;
  const title = info.isDocument
    ? info.page
      ? t("citation.page", { page: info.page })
      : t("citation.document")
    : info.title;
  const openPage = info.isDocument && onOpenPage ? () => onOpenPage(citedPlace(source, claim)) : null;
  const verdict = check ? t(`citation.check.${check}`) : "";
  const label = t("citation.label", { index: source.index, title: info.isDocument ? `${site}, ${title}` : title });
  const letter = site.replace(/^[^\p{L}\p{N}]+/u, "").charAt(0).toUpperCase() || "?";

  return (
    <PreviewCard.Root open={open} onOpenChange={setOpen}>
      <PreviewCard.Trigger
        {...(info.url
          ? { href: info.url, target: "_blank", rel: "noreferrer" }
          : { render: <button type="button" /> })}
        delay={200}
        closeDelay={100}
        aria-label={verdict ? `${label}. ${verdict}` : label}
        data-check={check ?? undefined}
        data-slot="citation"
        onClick={(event) => {
          if (coarse && !open) {
            event.preventDefault();
            setOpen(true);
          } else if (openPage) {
            setOpen(false);
            openPage();
          } else if (!info.url) {
            setOpen(true);
          }
        }}
        className={cn(
          "chatcn-focus relative -top-px ms-1 inline-flex h-[1.125rem] min-w-[1.125rem] cursor-pointer items-center justify-center rounded-(--chatcn-radius-xs) px-1 align-baseline",
          "bg-(color:--chatcn-fill) text-[0.75rem] leading-none font-medium text-(color:--chatcn-fg-muted) tabular-nums no-underline select-none",
          "ease-(--chatcn-ease-standard) transition-[color,background-color] duration-150",
          // Extends the hit area to 24 px without changing the line box.
          "after:absolute after:-inset-1 after:content-[''] pointer-coarse:after:-inset-3",
          "hover:bg-(color:--chatcn-fill-active) hover:text-(color:--chatcn-fg) data-[popup-open]:bg-(color:--chatcn-fill-active) data-[popup-open]:text-(color:--chatcn-fg)",
          // Only the alarm changes the reference: a dashed amber outline, so it does not rely on color alone.
          check === "notFound" && "border border-dashed border-amber-600 text-amber-800"
        )}
      >
        {source.index}
      </PreviewCard.Trigger>
      <PreviewCard.Portal>
        <PreviewCard.Positioner side="top" sideOffset={6} collisionPadding={8} className="z-50">
          <PreviewCard.Popup
            data-slot="citation-card"
            className={cn(
              "w-80 max-w-[calc(100vw-1rem)] origin-(--transform-origin) rounded-(--chatcn-radius-lg) bg-(color:--chatcn-surface) p-3 shadow-(--chatcn-shadow-md)",
              "ease-(--chatcn-ease-out) transition-[opacity,scale] duration-180",
              "data-[starting-style]:scale-96 data-[starting-style]:opacity-0",
              "data-[ending-style]:scale-98 data-[ending-style]:opacity-0 data-[ending-style]:duration-140",
              // Opened by keyboard focus: no animation.
              "data-[instant]:transition-none motion-reduce:transition-opacity"
            )}
          >
            <div className="flex min-w-0 items-center gap-2 text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle)">
              {/* A letter, not the site's favicon: fetching it would tell the site about this chat. */}
              <span
                aria-hidden="true"
                className="grid size-4 shrink-0 place-items-center rounded-(--chatcn-radius-xs) bg-(color:--chatcn-fill-active) leading-none font-medium text-(color:--chatcn-fg-muted) select-none"
              >
                {letter}
              </span>
              <span className="min-w-0 flex-1 truncate">{site}</span>
              <span className="font-medium tabular-nums">{source.index}</span>
            </div>
            <p className="mt-2 line-clamp-2 text-[0.875rem]/[1.25rem] font-medium tracking-[-0.003em] text-balance text-(color:--chatcn-fg)">
              {title}
            </p>
            {snippet && (
              <p className="mt-1 line-clamp-6 text-[0.8125rem]/[1.25rem] text-pretty text-(color:--chatcn-fg-muted)">
                {highlight(snippet, quote)}
              </p>
            )}
            {verdict && (
              <p
                className={cn(
                  "mt-2 text-[0.75rem]/[1rem] font-medium",
                  check === "notFound" ? "text-amber-800" : "text-(color:--chatcn-fg-subtle)"
                )}
              >
                {verdict}
              </p>
            )}
            <div className="-mx-1.5 mt-3 -mb-1.5 flex items-center justify-end gap-1 border-t border-(color:--chatcn-border) pt-1.5">
              {info.url && (
                <a href={info.url} target="_blank" rel="noreferrer" className={TEXT_BUTTON}>
                  <Icon paths={EXTERNAL_LINK} />
                  {t("citation.openSource")}
                </a>
              )}
              {openPage && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    openPage();
                  }}
                  className={TEXT_BUTTON}
                >
                  <Icon paths={EXTERNAL_LINK} />
                  {t("pdf.openOriginal")}
                </button>
              )}
              <CopyButton
                value={info.url ?? `${site}, ${title}`}
                label={info.url ? t("citation.copyLink") : t("citation.copyReference")}
              />
            </div>
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  );
}

/**
 * Text with its citations drawn as references. `context` is the whole block and `offset` the place of
 * `text` in it, so the card finds the full sentence even when part of it is bold.
 */
export function CitedText({ text, context = text, offset = 0 }) {
  const { sources, checks, onOpenPage } = useContext(CitationContext);
  const parts = useMemo(() => splitCitations(text, sources), [text, sources]);
  return parts.map((part, i) => {
    if (!part.source) return <React.Fragment key={i}>{part.text}</React.Fragment>;
    const claim = claimBefore(context, offset + part.start);
    const check = checks ? citationState(checks, part.source.index, claim) : null;
    return <Citation key={i} source={part.source} claim={claim} check={check} onOpenPage={onOpenPage} />;
  });
}
