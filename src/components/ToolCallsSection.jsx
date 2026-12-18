// Collapsible list of agent steps for the chat. Layout follows the "tool-calls-section" component:
// stacked category icons (rotated, one per category) in the header, "Used N tools", a vertical
// connector between steps, the category under each step, and Input/Output blocks that open per step.
// Adapted to JSX, lucide icons, the app's cn helper and the app's light and dark colors.
import { useMemo, useState } from "react";
import { Bot, CheckCircle2, ChevronDown, CircleAlert, Globe, Loader2, Route, Sparkles, Wrench } from "lucide-react";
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

const KNOWN_CATEGORIES = ["search", "research", "decisions", "skill", "agent", "tool", "governance"];

function CategoryIcon({ category, size = 16, className }) {
  const Icon = CATEGORY_ICONS[category] || Wrench;
  return <Icon size={size} className={className} aria-hidden="true" />;
}

function categoryLabel(category) {
  const key = category || "general";
  if (KNOWN_CATEGORIES.includes(key)) return t(`agent.category.${key}`);
  // Other categories (for example, integrations) show their own name, capitalized.
  return key
    .replace(/_/g, " ")
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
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
export function ToolCallsSection({ toolCalls = [], defaultExpanded = false, maxIconsToShow = 10, iconSize = 21, className }) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [expandedCalls, setExpandedCalls] = useState(() => new Set());

  // One icon per category in the header, as the original deduplicates them.
  const uniqueCalls = useMemo(() => {
    const seen = new Set();
    return toolCalls.filter((c) => {
      const category = c.tool_category || "general";
      if (seen.has(category)) return false;
      seen.add(category);
      return true;
    });
  }, [toolCalls]);

  if (toolCalls.length === 0) return null;

  const toggleCall = (index) =>
    setExpandedCalls((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const running = toolCalls.some((c) => c.status === "running");
  const displayIcons = uniqueCalls.slice(0, maxIconsToShow);
  const overflow = uniqueCalls.length - maxIconsToShow;

  return (
    <div className={cn("w-fit max-w-[35rem]", className)}>
      <button
        type="button"
        onClick={() => setIsExpanded((v) => !v)}
        className="flex cursor-pointer items-center gap-2 py-2 text-neutral-500 transition-colors hover:text-neutral-900"
        aria-expanded={isExpanded}
      >
        <div className="flex min-h-8 items-center -space-x-2">
          {displayIcons.map((call, index) => (
            <div
              key={`${call.tool_category}-${index}`}
              className="relative flex min-w-8 items-center justify-center"
              style={{
                rotate: displayIcons.length > 1 ? (index % 2 === 0 ? "8deg" : "-8deg") : "0deg",
                zIndex: index,
              }}
            >
              <div className="flex min-h-8 min-w-8 items-center justify-center rounded-lg bg-neutral-200 p-1 text-neutral-600">
                <CategoryIcon category={call.tool_category} size={iconSize} />
              </div>
            </div>
          ))}
          {overflow > 0 && (
            <div className="z-0 flex size-7 min-h-7 min-w-7 items-center justify-center rounded-lg bg-neutral-200 text-xs font-normal text-neutral-600">
              +{overflow}
            </div>
          )}
        </div>
        <span className="text-xs font-medium transition-all duration-200">
          {toolCalls.length === 1 ? t("agent.steps.usedOne") : t("agent.steps.used", { count: toolCalls.length })}
        </span>
        {running && <Loader2 className="size-3 animate-spin text-neutral-400" aria-hidden="true" />}
        <ChevronDown className={cn("size-4 transition-transform duration-200", isExpanded && "rotate-180")} />
      </button>

      <div
        className={cn(
          "overflow-hidden transition-all duration-200",
          isExpanded ? "max-h-[2000px] opacity-100" : "max-h-0 opacity-0"
        )}
      >
        <div className="space-y-0 pt-1">
          {toolCalls.map((call, index) => {
            const hasDetails = Boolean(call.inputs && Object.keys(call.inputs).length) || Boolean(formatContent(call.output));
            const isCallExpanded = expandedCalls.has(index);
            const isLast = index === toolCalls.length - 1;
            return (
              <div key={call.tool_call_id || `${call.tool_name}-step-${index}`} className="flex items-stretch gap-2">
                <div className="flex flex-col items-center self-stretch">
                  <div className="flex min-h-8 min-w-8 shrink-0 items-center justify-center text-neutral-500">
                    <CategoryIcon category={call.tool_category} size={iconSize - 5} />
                  </div>
                  {!isLast && <div className="min-h-4 w-px flex-1 bg-neutral-300" />}
                </div>

                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    className={cn("group/parent flex items-center gap-1 text-left", hasDetails && "cursor-pointer", !call.tool_category && "pt-2")}
                    onClick={() => hasDetails && toggleCall(index)}
                  >
                    <p
                      className={cn(
                        "text-xs font-medium text-neutral-600",
                        hasDetails && "group-hover/parent:text-neutral-900"
                      )}
                    >
                      {call.message || call.tool_name}
                    </p>
                    <StatusIcon status={call.status} />
                    {hasDetails && <ChevronDown className={cn("size-3.5 text-neutral-400 transition-transform", isCallExpanded && "rotate-180")} />}
                  </button>

                  {call.tool_category && (
                    <p className="text-[11px] capitalize text-neutral-400">{categoryLabel(call.tool_category)}</p>
                  )}

                  {isCallExpanded && hasDetails && (
                    <div className="mb-3 mt-2 w-fit space-y-2 rounded-xl bg-neutral-100 p-3 text-[11px] text-neutral-600">
                      {call.inputs && Object.keys(call.inputs).length > 0 && (
                        <div className="flex flex-col">
                          <span className="mb-1 font-medium text-neutral-400">{t("agent.steps.input")}</span>
                          <pre className="whitespace-pre-wrap break-words font-sans">{formatContent(call.inputs)}</pre>
                        </div>
                      )}
                      {formatContent(call.output) && (
                        <div className="flex flex-col">
                          <span className="mb-1 font-medium text-neutral-400">{t("agent.steps.output")}</span>
                          <pre className="whitespace-pre-wrap break-words font-sans">{formatContent(call.output)}</pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default ToolCallsSection;
