import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  Archive,
  ArchiveRestore,
  ArrowUp,
  ArrowUpDown,
  ArrowDown,
  BookOpen,
  Bot,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Mail,
  Maximize2,
  MessageSquare,
  Mic,
  PenLine,
  Plug,
  Plus,
  RotateCcw,
  Search,
  ScrollText,
  Settings,
  Sheet,
  ShieldAlert,
  Sparkles,
  Square,
  Table2,
  Telescope,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Bell,
  CheckCircle2,
  AlertTriangle,
  Info,
  CheckCheck,
} from "lucide-react";

import { GoogleLogoIcon } from "./icons";
import { ModelsRoutersPanel } from "./ModelsRoutersPanel";
import { UserInstructionsPanel } from "./UserInstructionsPanel";
import { cn } from "../lib/utils";
import { LogsPanel } from "./LogsPanel";
import { AGENT_SKILLS, GOOGLE_MCP_SERVERS } from "../mcp/googleMcp";

import { t, setLanguage, LANGUAGES } from "../i18n";
import { useLanguage } from "../i18n/useLanguage.js";

export const SettingsView = memo(function SettingsView({
  settingsSection,
  onChangeSection,
  agentsMd,
  onChangeAgentsMd,
  onResetAgentsMd,
  enabledSkills,
  onToggleSkill,
  onExportAgentsBundle,
  mcpEnabledApps,
  onToggleMcpApp,
  mcpConfig,
  onChangeMcpConfig,
  activeMcpCount,
  isConnectingGoogle,
  onStartGoogleLogin,
  onDisconnectGoogle,
  chatsCount,
  onSaveContextNow,
}) {
  const lang = useLanguage();
  const [expandedSkillId, setExpandedSkillId] = useState(null);
  const activeSkillsCount = AGENT_SKILLS.filter((s) => enabledSkills[s.id] !== false).length;

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-neutral-100 bg-white">
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-5 py-8 sm:px-8 md:flex-row">
        <aside className="w-full shrink-0 md:w-64">
          <div className="mb-4 px-2">
            <h1 className="text-lg font-semibold tracking-tight text-neutral-900">{t("settings.title")}</h1>
            <p className="mt-0.5 text-xs text-neutral-500">
              {t("settings.subtitle")}
            </p>
          </div>

          <nav className="flex flex-row gap-1.5 overflow-x-auto pb-2 md:flex-col md:overflow-visible md:pb-0">
            <button
              type="button"
              onClick={() => onChangeSection("agents-skills")}
              className={cn(
                "flex shrink-0 cursor-pointer items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 text-left text-xs font-medium transition-colors",
                settingsSection === "agents-skills"
                  ? "bg-neutral-900 text-white"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <span className="flex items-center gap-2">
                <Bot className="size-3.5" />
                <span>{t("settings.tab.agents")}</span>
              </span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 text-[10px] font-semibold",
                  settingsSection === "agents-skills"
                    ? "bg-white/20 text-white"
                    : "bg-neutral-200/80 text-neutral-700"
                )}
              >
                {activeSkillsCount}/{AGENT_SKILLS.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onChangeSection("google-mcp")}
              className={cn(
                "flex shrink-0 cursor-pointer items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 text-left text-xs font-medium transition-colors",
                settingsSection === "google-mcp"
                  ? "bg-neutral-900 text-white"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <span className="flex items-center gap-2">
                <Plug className="size-3.5" />
                <span>{t("settings.tab.mcp")}</span>
              </span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 text-[10px] font-semibold",
                  settingsSection === "google-mcp"
                    ? "bg-white/20 text-white"
                    : "bg-emerald-100 text-emerald-800"
                )}
              >
                {activeMcpCount}/{GOOGLE_MCP_SERVERS.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onChangeSection("models-routers")}
              className={cn(
                "flex shrink-0 cursor-pointer items-center gap-2 rounded-2xl px-3.5 py-2.5 text-left text-xs font-medium transition-colors",
                settingsSection === "models-routers"
                  ? "bg-neutral-900 text-white"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <Layers className="size-3.5" />
              <span>{t("settings.tab.models")}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeSection("instructions")}
              className={cn(
                "flex shrink-0 cursor-pointer items-center gap-2 rounded-2xl px-3.5 py-2.5 text-left text-xs font-medium transition-colors",
                settingsSection === "instructions"
                  ? "bg-neutral-900 text-white"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <PenLine className="size-3.5" />
              <span>{t("settings.tab.instructions")}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeSection("general")}
              className={cn(
                "flex shrink-0 cursor-pointer items-center gap-2 rounded-2xl px-3.5 py-2.5 text-left text-xs font-medium transition-colors",
                settingsSection === "general"
                  ? "bg-neutral-900 text-white"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <Settings className="size-3.5" />
              <span>{t("settings.tab.general")}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeSection("logs")}
              className={cn(
                "flex shrink-0 cursor-pointer items-center justify-between gap-2.5 rounded-2xl px-3.5 py-2.5 text-left text-xs font-medium transition-colors",
                settingsSection === "logs"
                  ? "bg-neutral-900 text-white"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <span className="flex items-center gap-2">
                <ScrollText className="size-3.5" />
                <span>{t("settings.tab.logs")}</span>
              </span>
            </button>
          </nav>
        </aside>

        <div className="min-w-0 flex-1 space-y-6">
          {settingsSection === "agents-skills" ? (
            <>
              <div className="flex flex-col justify-between gap-4 border-b border-neutral-100 pb-5 sm:flex-row sm:items-end">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700">
                    <Layers className="size-3" />
                    <span>{t("settings.agents.badge")}</span>
                  </div>
                  <h2 className="mt-2 text-xl font-semibold tracking-tight text-neutral-900">
                    {t("settings.agents.title")}
                  </h2>
                  <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-500">
                    {t("settings.agents.desc1")}<strong>AGENTS.md</strong>{t("settings.agents.desc2")}{" "}<strong>SKILL.md</strong>{t("settings.agents.desc3")}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onExportAgentsBundle}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-neutral-900 px-3.5 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90"
                >
                  <Download className="size-3.5" />
                  <span>{t("settings.agents.export")}</span>
                </button>
              </div>

              <div className="space-y-2.5 rounded-2xl border border-neutral-200/90 bg-white p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BookOpen className="size-4 text-neutral-800" />
                    <span className="text-sm font-semibold text-neutral-900">
                      {t("settings.agents.globalTitle")}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onResetAgentsMd}
                    className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                  >
                    {t("settings.agents.reset")}
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={agentsMd}
                  onChange={(e) => onChangeAgentsMd(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-neutral-50 p-3 font-mono text-xs leading-relaxed text-neutral-800 outline-none focus:border-neutral-400 focus:bg-white"
                />
              </div>

              <div className="space-y-3">
                <span className="block text-xs font-semibold text-neutral-800">
                  {t("settings.agents.skillsTitle")}
                </span>

                {AGENT_SKILLS.map((skill) => {
                  const isEnabled = enabledSkills[skill.id] !== false;
                  const isExpanded = expandedSkillId === skill.id;
                  return (
                    <div
                      key={skill.id}
                      className="rounded-2xl border border-neutral-200/90 bg-neutral-50/50 p-4"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-neutral-900">
                              {skill.name}
                            </span>
                            <span className="rounded-md bg-neutral-200/70 px-1.5 py-0.5 font-mono text-[10px] text-neutral-600">
                              {skill.slug}/SKILL.md
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-neutral-500">{skill.description}</p>
                          <button
                            type="button"
                            onClick={() => setExpandedSkillId(isExpanded ? null : skill.id)}
                            className="mt-2 inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-neutral-600 hover:text-neutral-900"
                          >
                            <span>{isExpanded ? t("settings.agents.hideSkill") : t("settings.agents.showSkill")}</span>
                            <ChevronDown
                              className={cn(
                                "size-3 transition-transform",
                                isExpanded && "rotate-180"
                              )}
                            />
                          </button>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={isEnabled}
                          onClick={() => onToggleSkill(skill)}
                          className={cn(
                            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors",
                            isEnabled ? "bg-neutral-900" : "bg-neutral-300"
                          )}
                        >
                          <span
                            className={cn(
                              "inline-block size-4 transform rounded-full bg-white transition-transform",
                              isEnabled ? "translate-x-6" : "translate-x-1"
                            )}
                          />
                        </button>
                      </div>

                      {isExpanded && (
                        <pre className="mt-3 overflow-x-auto rounded-xl border border-neutral-200 bg-white p-3 font-mono text-[11px] leading-relaxed text-neutral-700">
                          {skill.skillMd}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-4 rounded-2xl border border-neutral-200/90 bg-white p-4">
                <div>
                  <div className="text-sm font-semibold text-neutral-900">
                    {t("settings.hitl.title")}
                  </div>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    {t("settings.hitl.desc")}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!mcpConfig.autoApproveWrites}
                  onClick={() =>
                    onChangeMcpConfig({ autoApproveWrites: !mcpConfig.autoApproveWrites })
                  }
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors",
                    !mcpConfig.autoApproveWrites ? "bg-neutral-900" : "bg-neutral-300"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block size-4 transform rounded-full bg-white transition-transform",
                      !mcpConfig.autoApproveWrites ? "translate-x-6" : "translate-x-1"
                    )}
                  />
                </button>
              </div>
            </>
          ) : settingsSection === "instructions" ? (
            <UserInstructionsPanel />
          ) : settingsSection === "models-routers" ? (
            <ModelsRoutersPanel />
          ) : settingsSection === "google-mcp" ? (
            <>
              <div className="border-b border-neutral-100 pb-5">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
                  <Plug className="size-3" />
                  <span>{t("settings.mcp.badge")}</span>
                </div>
                <h2 className="mt-2 text-xl font-semibold tracking-tight text-neutral-900">
                  {t("settings.mcp.title")}
                </h2>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-500">
                  {t("settings.mcp.desc1")}<strong>Gemini Docs MCP</strong>{t("settings.mcp.desc2")}
                </p>
              </div>

              <div className="rounded-2xl border border-neutral-200/90 bg-white p-5 shadow-2xs">
                {mcpConfig.googleAccount?.email ? (
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div className="flex items-center gap-3.5">
                      {mcpConfig.googleAccount.picture ? (
                        <img
                          src={mcpConfig.googleAccount.picture}
                          alt={mcpConfig.googleAccount.name}
                          className="size-11 rounded-full border border-neutral-200 object-cover"
                        />
                      ) : (
                        <div className="grid size-11 shrink-0 place-items-center rounded-full bg-neutral-900 text-sm font-semibold text-white">
                          {(mcpConfig.googleAccount.name || mcpConfig.googleAccount.email)
                            .charAt(0)
                            .toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-neutral-900">
                            {mcpConfig.googleAccount.name}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                            <Check className="size-2.5" />
                            {t("settings.google.connected")}
                          </span>
                        </div>
                        <p className="truncate text-xs text-neutral-500">
                          {mcpConfig.googleAccount.email}
                        </p>
                        <p className="mt-0.5 text-[11px] text-neutral-400">
                          {t("settings.google.appsCount", { active: activeMcpCount, total: GOOGLE_MCP_SERVERS.length })}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onStartGoogleLogin}
                        className="cursor-pointer rounded-full border border-neutral-200 px-3.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100"
                      >
                        {t("settings.google.switch")}
                      </button>
                      <button
                        type="button"
                        onClick={onDisconnectGoogle}
                        className="cursor-pointer rounded-full border border-red-200 bg-red-50/60 px-3.5 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100"
                      >
                        {t("settings.google.disconnect")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-neutral-900">
                        {t("settings.google.connectTitle")}
                      </h3>
                      <p className="max-w-xl text-xs text-neutral-500">
                        {t("settings.google.connectDesc")}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isConnectingGoogle}
                      onClick={onStartGoogleLogin}
                      className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2.5 rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-900 shadow-2xs transition-colors hover:bg-neutral-50 disabled:opacity-50"
                    >
                      {isConnectingGoogle ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <GoogleLogoIcon />
                      )}
                      <span>{t("settings.google.signIn")}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-neutral-800">
                    {t("settings.google.available")}
                  </span>
                  {!mcpConfig.googleAccount?.email && (
                    <span className="text-[11px] text-amber-700">
                      {t("settings.google.connectFirst")}
                    </span>
                  )}
                </div>

                {GOOGLE_MCP_SERVERS.map((srv) => {
                  const isAccountReady = !srv.requiresGoogleLogin || Boolean(mcpConfig.googleAccount?.email);
                  const enabled = isAccountReady && Boolean(mcpEnabledApps[srv.id]);
                  const IconComponent =
                    srv.id === "geminiDocs"
                      ? BookOpen
                      : srv.id === "drive"
                      ? FolderOpen
                      : srv.id === "gmail"
                      ? Mail
                      : srv.id === "calendar"
                      ? Calendar
                      : srv.id === "sheets"
                      ? Sheet
                      : FileText;

                  return (
                    <div
                      key={srv.id}
                      className={cn(
                        "flex flex-col justify-between gap-4 rounded-2xl border border-neutral-200/90 bg-neutral-50/50 p-4 sm:flex-row sm:items-center",
                        !isAccountReady && "opacity-65"
                      )}
                    >
                      <div className="flex min-w-0 items-start gap-3.5">
                        <div className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-2xl border border-neutral-200 bg-white text-neutral-800 shadow-2xs">
                          <IconComponent className="size-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-neutral-900">{srv.name}</span>
                            <span className="rounded-md bg-neutral-200/70 px-1.5 py-0.5 font-mono text-[10px] text-neutral-600">
                              {srv.namespace}
                            </span>
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 text-[10px] font-medium",
                                enabled
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-neutral-200/70 text-neutral-500"
                              )}
                            >
                              {enabled
                                ? srv.requiresGoogleLogin
                                  ? t("settings.status.authorized")
                                  : t("settings.status.active")
                                : isAccountReady
                                ? t("settings.status.off")
                                : t("settings.status.waiting")}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-neutral-500">{srv.description}</p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {srv.tools.map((toolName) => (
                              <span
                                key={toolName}
                                className="rounded-md border border-neutral-200/80 bg-white px-2 py-0.5 font-mono text-[10px] text-neutral-600"
                              >
                                {toolName}()
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() => {
                          if (!isAccountReady) {
                            onStartGoogleLogin();
                            return;
                          }
                          onToggleMcpApp(srv);
                        }}
                        className={cn(
                          "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center self-end rounded-full transition-colors sm:self-center",
                          enabled ? "bg-neutral-900" : "bg-neutral-300"
                        )}
                      >
                        <span
                          className={cn(
                            "inline-block size-4 transform rounded-full bg-white transition-transform",
                            enabled ? "translate-x-6" : "translate-x-1"
                          )}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3 rounded-2xl border border-neutral-200/90 bg-white p-5">
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900">
                    {t("settings.google.oauthTitle")}
                  </h3>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    {t("settings.google.oauthDesc")}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-neutral-600">
                      Google OAuth Client ID
                    </label>
                    <input
                      type="text"
                      value={mcpConfig.oauthClientId || ""}
                      onChange={(e) => onChangeMcpConfig({ oauthClientId: e.target.value })}
                      placeholder="123456789-xxxx.apps.googleusercontent.com"
                      className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-800 placeholder-neutral-400 outline-none focus:border-neutral-400 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-neutral-600">
                      {t("settings.google.gateway")}
                    </label>
                    <input
                      type="url"
                      value={mcpConfig.customEndpoint || ""}
                      onChange={(e) => onChangeMcpConfig({ customEndpoint: e.target.value })}
                      placeholder="https://mcp.sua-organizacao.com/rpc"
                      className="w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-800 placeholder-neutral-400 outline-none focus:border-neutral-400 focus:bg-white"
                    />
                  </div>
                </div>
              </div>
            </>
          ) : settingsSection === "logs" ? (
            <LogsPanel />
          ) : (
            <div className="space-y-4">
              <div className="border-b border-neutral-100 pb-4">
                <h2 className="text-xl font-semibold tracking-tight text-neutral-900">
                  Geral e Armazenamento
                </h2>
                <p className="mt-1 text-xs text-neutral-500">
                  {t("settings.general.desc")}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-neutral-200/90 bg-neutral-50/50 p-4">
                <div>
                  <div className="text-sm font-medium text-neutral-900">{t("settings.language")}</div>
                  <p className="mt-0.5 text-xs text-neutral-500">{t("settings.language.hint")}</p>
                </div>
                <select
                  value={lang}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="rounded-md border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-800"
                >
                  {Object.entries(LANGUAGES).map(([code, label]) => (
                    <option key={code} value={code}>{label}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-neutral-200/90 bg-neutral-50/50 p-4">
                <div>
                  <div className="text-sm font-medium text-neutral-900">
                    {t("settings.general.storedTitle")}
                  </div>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    {t("settings.general.count", { count: chatsCount })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSaveContextNow}
                  className="cursor-pointer rounded-full bg-neutral-900 px-4 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90"
                >
                  {t("settings.general.saveNow")}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
});

/** Ícone vetorial oficial multicolorido do Google */
