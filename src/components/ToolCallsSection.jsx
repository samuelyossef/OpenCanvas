// Collapsible list of agent steps (tool calls) for the chat: a stack of category icons in the header,
// and one row per step with its status and optional input/output. Adapted from the shadcn-style
// "tool-calls-section" component: JSX, the app's own cn helper and neutral palette, lucide icons.
import { useMemo, useState } from "react";
import { Bot, CheckCircle2, ChevronDown, CircleAlert, Loader2, Sparkles, Wrench, Globe, Route } from "lucide-react";
import { cn } from "../lib/utils";
import { t } from "../i18n";

const CATEGORY_ICONS = {
  search: Globe,
  research: Route,
  decisions: Sparkles,
  skill: Sparkles,
  agent: Bot,
  tool: Wrench,
};

function CategoryIcon({ category, size = 16, className }) {
  const Icon = CATEGORY_ICONS[category] || Wrench;
  return <Icon size={size} className={className} aria-hidden="true" />;
}

function StatusIcon({ status }) {
  if (status === "running") return <Loader2 className="size-3.5 animate-spin text-neutral-500" aria-label={t("agent.steps.running")} />;
  if (status === "error") return <CircleAlert className="size-3.5 text-red-600" aria-label={t("agent.steps.error")} />;
  return <CheckCircle2 className="size-3.5 text-emerald-600" aria-label={t("agent.steps.done")} />;
}

function formatContent(content) {
  if (content == null || content === "") return "";
  if (typeof content === "string") return content;
  try {
    return JSON.stringify(content, null, 2);
  } catch {
    return String(content);
  }
}

/**
 * toolCalls: [{ tool_call_id, tool_name, tool_category, message, status: "running" | "done" | "error", inputs, output }]
 */
export function ToolCallsSection({ toolCalls = [], defaultExpanded = false, maxIconsToShow = 6, className }) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [expanded, setExpanded] = useState(() => new Set());

  const uniqueCategories = useMemo(() => {
    const seen = new Set();
    return toolCalls.filter((c) => {
      const category = c.tool_category || "general";
      if (seen.has(category)) return false;
      seen.add(category);
      return true;
    });
  }, [toolCalls]);

  if (toolCalls.length === 0) return null;

  const toggleRow = (index) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const running = toolCalls.some((c) => c.status === "running");
  const shown = uniqueCategories.slice(0, maxIconsToShow);

  return (
    <div className={cn("w-full max-w-[35rem]", className)}>
      <button
        type="button"
        onClick={() => setIsExpanded((v) => !v)}
        className="flex cursor-pointer items-center gap-2 py-1.5 text-xs font-medium text-neutral-500 transition-colors hover:text-neutral-900"
        aria-expanded={isExpanded}
      >
        <span className="flex items-center -space-x-1.5">
          {shown.map((call, index) => (
            <span
              key={`${call.tool_category}-${index}`}
              className="flex size-6 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600"
              style={{ zIndex: shown.length - index }}
            >
              <CategoryIcon category={call.tool_category} size={13} />
            </span>
          ))}
        </span>
        <span>{t("agent.steps.title", { count: toolCalls.length })}</span>
        {running && <Loader2 className="size-3 animate-spin text-neutral-400" aria-hidden="true" />}
        <ChevronDown className={cn("size-3.5 transition-transform duration-200", isExpanded && "rotate-180")} />
      </button>

      {isExpanded && (
        <ol className="mt-1 space-y-0 border-l border-neutral-200 pl-3">
          {toolCalls.map((call, index) => {
            const hasDetails = Boolean(call.inputs) || Boolean(formatContent(call.output));
            const isOpen = expanded.has(index);
            return (
              <li key={call.tool_call_id || `${call.tool_name}-${index}`} className="relative py-1.5 pl-3">
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 shrink-0 text-neutral-500">
                    <CategoryIcon category={call.tool_category} size={14} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => hasDetails && toggleRow(index)}
                      className={cn("flex w-full items-center gap-1.5 text-left", hasDetails && "cursor-pointer")}
                    >
                      <span className="min-w-0 flex-1 break-words text-xs font-medium text-neutral-700">
                        {call.message || call.tool_name}
                      </span>
                      <StatusIcon status={call.status} />
                      {hasDetails && <ChevronDown className={cn("size-3 text-neutral-400 transition-transform", isOpen && "rotate-180")} />}
                    </button>
                    {isOpen && hasDetails && (
                      <div className="mt-1.5 space-y-2 rounded-xl bg-neutral-100/80 p-2.5 text-[11px] text-neutral-600">
                        {call.inputs && Object.keys(call.inputs).length > 0 && (
                          <div>
                            <span className="mb-0.5 block font-medium text-neutral-400">{t("agent.steps.input")}</span>
                            <pre className="whitespace-pre-wrap break-words font-sans">{formatContent(call.inputs)}</pre>
                          </div>
                        )}
                        {formatContent(call.output) && (
                          <div>
                            <span className="mb-0.5 block font-medium text-neutral-400">{t("agent.steps.output")}</span>
                            <pre className="whitespace-pre-wrap break-words font-sans">{formatContent(call.output)}</pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export default ToolCallsSection;
