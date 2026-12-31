import { t } from "../i18n";
import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CitedText } from "./Citation.jsx";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Check,
  Copy,
  Download,
  LineChart,
  Maximize2,
  Pencil,
  PieChart,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import {
  MAX_CHART_POINTS,
  MAX_TABLE_RENDER_ROWS,
  buildChartConfigFromTable,
  extractMarkdownTables,
  parseChartBlock,
  parseCsvToTable,
  parseJsonToTable,
  parseMarkdownTableLines,
  parseSortableNumber,
  parseXmlToTable,
  splitChatContent,
  stripInlineMarkdown,
  tableToCsv,
  tableToMarkdown,
} from "../lib/dataParsers.js";

export {
  buildChartConfigFromTable,
  extractMarkdownTables,
  parseChartBlock,
  parseCsvToTable,
  parseJsonToTable,
  parseMarkdownTableLines,
  parseSortableNumber,
  parseXmlToTable,
  splitChatContent,
  stripInlineMarkdown,
  tableToCsv,
  tableToMarkdown,
};

const SPRING = { type: "spring", stiffness: 440, damping: 34 };
const CHART_PALETTE = ["#171717", "#059669", "#2563eb", "#d97706", "#7c3aed", "#db2777"];

function cn(...classes) {
  return classes.filter(Boolean).join(" ");
}

function safeFileBase(value, fallback) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/gi, "-") || fallback;
}

function downloadBlob(content, mime, filename) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// ============================================================================
// 1. INTERACTIVE TABLE (DataTableBlockView)
// ============================================================================

/** Grade editável de células, cabeçalhos, linhas e colunas (usada no Canvas). */
function EditableGrid({ headers = [], rows = [], alignments = [], onChange }) {
  const width = headers.length;
  const grid = rows.map((row) => headers.map((_, j) => String(row?.[j] ?? "")));
  const alignAt = (j) => alignments[j] || "left";
  const aligns = headers.map((_, i) => alignAt(i));
  const emit = (h, r, a) => onChange?.({ headers: h, rows: r, alignments: a });

  const setHeader = (c, v) => emit(headers.map((h, i) => (i === c ? v : h)), grid, aligns);
  const setCell = (r, c, v) =>
    emit(headers, grid.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)), aligns);
  const addRow = () => emit(headers, [...grid, headers.map(() => "")], aligns);
  const delRow = (r) => emit(headers, grid.filter((_, i) => i !== r), aligns);
  const addCol = () =>
    emit([...headers, t("data.columnN", { n: width + 1 })], grid.map((row) => [...row, ""]), [...aligns, "left"]);
  const delCol = (c) => {
    if (width <= 1) return;
    emit(
      headers.filter((_, i) => i !== c),
      grid.map((row) => row.filter((_, j) => j !== c)),
      aligns.filter((_, i) => i !== c)
    );
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <thead className="bg-neutral-50 text-[11px] font-semibold text-neutral-700">
          <tr className="border-b border-neutral-200">
            {headers.map((h, c) => (
              <th key={c} className="px-2 py-2">
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={h}
                    onChange={(e) => setHeader(c, e.target.value)}
                    aria-label={`Cabeçalho da coluna ${c + 1}`}
                    style={{ textAlign: alignAt(c) }}
                    className="min-w-[6rem] flex-1 rounded-md border border-neutral-200 bg-white px-2 py-1 font-semibold text-neutral-900 outline-none focus:border-neutral-400"
                  />
                  {width > 1 && (
                    <button
                      type="button"
                      onClick={() => delCol(c)}
                      title={t("data.removeColumn")}
                      aria-label={t("data.removeColumnN", { n: c + 1 })}
                      className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-neutral-400 hover:bg-neutral-200/70 hover:text-neutral-900"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  )}
                </div>
              </th>
            ))}
            <th className="w-8" />
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 bg-white text-neutral-800">
          {grid.map((row, r) => (
            <tr key={r}>
              {headers.map((_, c) => (
                <td key={c} className="px-2 py-1.5">
                  <input
                    type="text"
                    value={row[c]}
                    onChange={(e) => setCell(r, c, e.target.value)}
                    aria-label={t("data.cellAria", { row: r + 1, col: c + 1 })}
                    style={{ textAlign: alignAt(c) }}
                    className="w-full min-w-[5rem] rounded-md border border-transparent bg-transparent px-2 py-1 text-neutral-800 outline-none hover:border-neutral-200 focus:border-neutral-400 focus:bg-white"
                  />
                </td>
              ))}
              <td className="px-1">
                <button
                  type="button"
                  onClick={() => delRow(r)}
                  title={t("data.removeRow")}
                  aria-label={t("data.removeRowN", { n: r + 1 })}
                  className="grid size-6 cursor-pointer place-items-center rounded-full text-neutral-400 hover:bg-neutral-200/70 hover:text-neutral-900"
                >
                  <Trash2 className="size-3" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center gap-2 border-t border-neutral-100 px-3 py-2 text-[11px]">
        <button
          type="button"
          onClick={addRow}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 font-medium text-neutral-700 hover:bg-neutral-100"
        >
          <Plus className="size-3" />
          <span>{t("data.row")}</span>
        </button>
        <button
          type="button"
          onClick={addCol}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 font-medium text-neutral-700 hover:bg-neutral-100"
        >
          <Plus className="size-3" />
          <span>{t("data.column")}</span>
        </button>
      </div>
    </div>
  );
}

export const DataTableBlockView = memo(function DataTableBlockView({
  headers = [],
  rows = [],
  alignments = [],
  defaultShowChart = false,
  onChange,
}) {
  const [query, setQuery] = useState("");
  const [sortCol, setSortCol] = useState(null);
  const [sortDir, setSortDir] = useState("asc");
  const [copiedFmt, setCopiedFmt] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [showInlineChart, setShowInlineChart] = useState(defaultShowChart);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!expanded) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  const inlineChartConfig = useMemo(
    () => buildChartConfigFromTable({ headers, rows }, t("data.chartTitle")),
    [headers, rows]
  );

  const filteredAndSortedRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? rows.filter((r) => r.some((cell) => stripInlineMarkdown(cell).toLowerCase().includes(q)))
      : rows;

    if (sortCol === null) return filtered;

    return [...filtered].sort((a, b) => {
      const valA = a[sortCol] ?? "";
      const valB = b[sortCol] ?? "";
      const numA = parseSortableNumber(valA);
      const numB = parseSortableNumber(valB);

      let cmp;
      if (numA !== null && numB !== null) {
        cmp = numA - numB;
      } else {
        cmp = stripInlineMarkdown(valA).localeCompare(stripInlineMarkdown(valB), "pt-BR", {
          numeric: true,
          sensitivity: "base",
        });
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [rows, query, sortCol, sortDir]);

  const visibleRows = filteredAndSortedRows.slice(0, MAX_TABLE_RENDER_ROWS);
  const isTruncated = filteredAndSortedRows.length > visibleRows.length;

  const toggleSort = (colIdx) => {
    if (sortCol !== colIdx) {
      setSortCol(colIdx);
      setSortDir("asc");
    } else if (sortDir === "asc") {
      setSortDir("desc");
    } else {
      setSortCol(null);
      setSortDir("asc");
    }
  };

  const handleCopy = (fmt) => {
    const content =
      fmt === "csv"
        ? tableToCsv(headers, filteredAndSortedRows)
        : tableToMarkdown(headers, filteredAndSortedRows, alignments);
    navigator.clipboard?.writeText(content);
    setCopiedFmt(fmt);
    window.setTimeout(() => setCopiedFmt(null), 1600);
  };

  const handleDownloadCsv = () => {
    const csv = tableToCsv(headers, filteredAndSortedRows);
    downloadBlob("﻿" + csv, "text/csv;charset=utf-8;", "tabela-extraida.csv");
  };

  const renderTableGrid = (isModal = false) => (
    <div className={cn("overflow-x-auto", isModal && "max-h-[70dvh]")}>
      <table className="w-full border-collapse text-left text-xs">
        <thead className="sticky top-0 z-10 bg-neutral-50 text-[11px] font-semibold text-neutral-700">
          <tr className="border-b border-neutral-200">
            {headers.map((h, idx) => {
              const align = alignments[idx] || "left";
              const isSorted = sortCol === idx;
              return (
                <th key={idx} style={{ textAlign: align }} className="px-3.5 py-2.5 whitespace-nowrap select-none">
                  <button
                    type="button"
                    onClick={() => toggleSort(idx)}
                    className="inline-flex cursor-pointer items-center gap-1 hover:text-neutral-950"
                  >
                    <span>{stripInlineMarkdown(h)}</span>
                    {isSorted ? (
                      sortDir === "asc" ? (
                        <ArrowUp className="size-3 text-neutral-900" />
                      ) : (
                        <ArrowDown className="size-3 text-neutral-900" />
                      )
                    ) : (
                      <ArrowUpDown className="size-3 text-neutral-400" />
                    )}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 bg-white text-neutral-800">
          {visibleRows.length === 0 ? (
            <tr>
              <td colSpan={headers.length} className="px-4 py-6 text-center text-neutral-400">
                {t("data.noRows", { query })}
              </td>
            </tr>
          ) : (
            visibleRows.map((row, rIdx) => (
              <tr key={rIdx} className="transition-colors hover:bg-neutral-50/90">
                {headers.map((_, cIdx) => (
                  <td key={cIdx} style={{ textAlign: alignments[cIdx] || "left" }} className="px-3.5 py-2 align-top">
                    <CitedText text={stripInlineMarkdown(row[cIdx] ?? "")} />
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
      {isTruncated && (
        <p className="px-3.5 py-2 text-[11px] text-neutral-500">
          {t("data.showing", { shown: visibleRows.length, total: filteredAndSortedRows.length })}
        </p>
      )}
    </div>
  );

  return (
    <>
      <div className="my-2.5 overflow-hidden rounded-2xl border border-neutral-200/90 bg-white shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200/80 bg-neutral-50/80 px-3 py-2 text-[11px]">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 font-medium text-neutral-600">
              <Table2 className="size-3.5 text-neutral-500" />
              <span>
                {filteredAndSortedRows.length} linha(s) · {headers.length} col.
              </span>
            </span>
            {rows.length > 3 && !editing && (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2 size-3 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filtrar…"
                  aria-label="Filtrar linhas da tabela"
                  className="w-28 rounded-full border border-neutral-200 bg-white py-0.5 pr-2 pl-6 text-[11px] text-neutral-800 placeholder-neutral-400 outline-none focus:w-36 focus:border-neutral-400"
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-1">
            {onChange && (
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 font-medium transition-colors",
                  editing
                    ? "bg-neutral-900 text-white"
                    : "border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950"
                )}
              >
                <Pencil className="size-3" />
                <span>{editing ? t("data.done") : t("data.edit")}</span>
              </button>
            )}
            {inlineChartConfig && (
              <button
                type="button"
                onClick={() => setShowInlineChart((v) => !v)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 font-medium transition-colors",
                  showInlineChart
                    ? "bg-neutral-900 text-white"
                    : "border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950"
                )}
              >
                <BarChart3 className="size-3" />
                <span>{showInlineChart ? t("data.hideChart") : t("data.chart")}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleCopy("csv")}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-medium text-neutral-600 hover:bg-neutral-200/70 hover:text-neutral-900"
            >
              {copiedFmt === "csv" ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => handleCopy("md")}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-medium text-neutral-600 hover:bg-neutral-200/70 hover:text-neutral-900"
            >
              {copiedFmt === "md" ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
              <span>MD</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              title="Baixar arquivo .csv"
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-medium text-neutral-600 hover:bg-neutral-200/70 hover:text-neutral-900"
            >
              <Download className="size-3" />
            </button>
            <button
              type="button"
              onClick={() => setExpanded(true)}
              title="Expandir tabela"
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-medium text-neutral-600 hover:bg-neutral-200/70 hover:text-neutral-900"
            >
              <Maximize2 className="size-3" />
            </button>
          </div>
        </div>

        {showInlineChart && inlineChartConfig && (
          <div className="border-b border-neutral-200/80 bg-neutral-50/40 p-2.5">
            <DataChartBlockView config={inlineChartConfig} />
          </div>
        )}

        {editing && onChange ? (
          <EditableGrid headers={headers} rows={rows} alignments={alignments} onChange={onChange} />
        ) : (
          renderTableGrid(false)
        )}
      </div>

      {typeof document !== "undefined" && createPortal(
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setExpanded(false)}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 p-4 backdrop-blur-[2px]"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={SPRING}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-5xl overflow-hidden rounded-3xl border border-neutral-200 bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-neutral-900">
                  <Table2 className="size-4" />
                  <span>{t("data.expandedTable", { n: filteredAndSortedRows.length })}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadCsv}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-neutral-900 px-3 py-1 text-xs font-medium text-white transition-transform hover:opacity-90 active:scale-95"
                  >
                    <Download className="size-3.5" />
                    <span>Baixar CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpanded(false)}
                    aria-label={t("data.closeExpandedTable")}
                    className="grid size-7 cursor-pointer place-items-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </div>
              {renderTableGrid(true)}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body
      )}
    </>
  );
});

// ============================================================================
// 2. GRÁFICO INTERATIVO (DataChartBlockView)
// ============================================================================

export const DataChartBlockView = memo(function DataChartBlockView({
  config,
  inOverlay = false,
  controlledType,
  onChartTypeChange,
  onChange,
}) {
  const normalized = useMemo(() => {
    const rawData = Array.isArray(config?.data) ? config.data.slice(0, MAX_CHART_POINTS) : [];
    if (rawData.length === 0) return null;
    const keys = Object.keys(rawData[0] || {});
    const xKey = config?.xKey && keys.includes(config.xKey) ? config.xKey : keys[0];
    const detectedSeries =
      Array.isArray(config?.series) && config.series.length > 0
        ? config.series.filter((s) => keys.includes(s) && s !== xKey)
        : keys.filter((k) => k !== xKey && typeof rawData[0][k] === "number");

    if (!xKey || detectedSeries.length === 0) return null;
    const rows = rawData.map((row) => {
      const cleanRow = { [xKey]: String(row[xKey] ?? "") };
      detectedSeries.forEach((s) => {
        const n = typeof row[s] === "number" ? row[s] : parseSortableNumber(String(row[s] ?? "")) ?? 0;
        cleanRow[s] = n;
      });
      return cleanRow;
    });

    return {
      title: config?.title || t("data.chartDefaultTitle"),
      defaultType: ["bar", "line", "area", "pie", "table"].includes(config?.type) ? config.type : "bar",
      xKey,
      series: detectedSeries,
      rows,
    };
  }, [config]);

  const [internalType, setInternalType] = useState(normalized?.defaultType || "bar");
  const chartType = controlledType ?? internalType;
  const setChartType = onChartTypeChange ?? setInternalType;
  const [selectedPieSeries, setSelectedPieSeries] = useState(normalized?.series?.[0] || "");
  const [hoverIdx, setHoverIdx] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [dataEditing, setDataEditing] = useState(false);
  const svgRef = useRef(null);
  const chartInstanceId = useRef(`chart-${Math.random().toString(36).slice(2, 8)}`).current;

  useEffect(() => {
    if (normalized?.defaultType) setInternalType(normalized.defaultType);
  }, [normalized?.defaultType]);

  useEffect(() => {
    if (!expanded) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  useEffect(() => {
    if (normalized?.series?.length && !normalized.series.includes(selectedPieSeries)) {
      setSelectedPieSeries(normalized.series[0]);
    }
  }, [normalized?.series, selectedPieSeries]);

  const summaryStats = useMemo(() => {
    if (!normalized) return null;
    const primarySeries = chartType === "pie" && selectedPieSeries ? selectedPieSeries : normalized.series[0];
    const values = normalized.rows.map((r) => Number(r[primarySeries]) || 0);
    const total = values.reduce((acc, v) => acc + v, 0);
    const avg = values.length ? total / values.length : 0;
    const max = values.length ? Math.max(...values) : 0;
    const maxRow = normalized.rows.find((r) => (Number(r[primarySeries]) || 0) === max);
    const formatNum = (n) => n.toLocaleString("pt-BR", { maximumFractionDigits: Number.isInteger(n) ? 0 : 2 });
    return {
      seriesName: primarySeries,
      total: formatNum(total),
      avg: formatNum(avg),
      max: formatNum(max),
      maxLabel: maxRow ? String(maxRow[normalized.xKey] || "") : "",
    };
  }, [normalized, chartType, selectedPieSeries]);

  if (!normalized) return null;

  const { title, xKey, series, rows } = normalized;
  const maxVal = Math.max(1, ...rows.flatMap((r) => series.map((s) => Math.max(0, Number(r[s]) || 0))));

  const handleChartGridChange = ({ headers: nextHeaders, rows: nextRows }) => {
    if (!onChange) return;
    const data = nextRows.map((row) => {
      const item = {};
      nextHeaders.forEach((key, i) => {
        item[key] = i === 0 ? String(row[i] ?? "") : parseSortableNumber(String(row[i] ?? "")) ?? 0;
      });
      return item;
    });
    onChange({ ...config, xKey: nextHeaders[0], series: nextHeaders.slice(1), data });
  };

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    const svgStr = new XMLSerializer().serializeToString(svgRef.current);
    downloadBlob(svgStr, "image/svg+xml;charset=utf-8", `${safeFileBase(title, "grafico")}.svg`);
  };

  const handleDownloadChartCsv = () => {
    const headers = [xKey, ...series];
    const tableRows = rows.map((r) => headers.map((h) => String(r[h] ?? "")));
    const csv = tableToCsv(headers, tableRows);
    downloadBlob("﻿" + csv, "text/csv;charset=utf-8;", `${safeFileBase(title, "dados")}.csv`);
  };

  const svgW = 640;
  const svgH = 250;
  const padL = 48;
  const padR = 20;
  const padT = 22;
  const padB = 42;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  return (
    <div className="my-2.5 overflow-hidden rounded-2xl border border-neutral-200/90 bg-white shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200/80 bg-neutral-50/90 px-4 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <BarChart3 className="size-3.5 shrink-0 text-neutral-700" />
            <h4 className="truncate text-xs font-semibold text-neutral-900">{title}</h4>
          </div>
          <p className="mt-0.5 text-[10.5px] text-neutral-500">
            {rows.length} registro(s) · Série principal:{" "}
            <strong className="font-medium text-neutral-700">{summaryStats?.seriesName}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <div className="flex items-center rounded-full border border-neutral-200/80 bg-white p-0.5 text-[10.5px]">
            {[
              { id: "bar", label: "Barras", Icon: BarChart3 },
              { id: "line", label: t("data.lineType"), Icon: LineChart },
              { id: "area", label: "Área", Icon: LineChart },
              { id: "pie", label: "Pizza", Icon: PieChart },
              { id: "table", label: t("data.tableType"), Icon: Table2 },
            ].map(({ id, label, Icon }) => {
              const active = chartType === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setChartType(id)}
                  className={cn(
                    "relative inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 font-medium transition-colors",
                    active ? "text-white" : "text-neutral-500 hover:text-neutral-900"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId={`${chartInstanceId}-pill`}
                      transition={SPRING}
                      className="absolute inset-0 rounded-full bg-neutral-900"
                    />
                  )}
                  <Icon className="relative z-10 size-2.5" />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>

          {onChange && !inOverlay && (
            <button
              type="button"
              onClick={() => setDataEditing((v) => !v)}
              title={t("data.editChartData")}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-[10.5px] font-medium transition-colors",
                dataEditing ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-200/70 hover:text-neutral-900"
              )}
            >
              <Pencil className="size-3" />
              <span>{dataEditing ? t("data.done") : t("data.edit")}</span>
            </button>
          )}
          {chartType !== "table" && (
            <button
              type="button"
              onClick={handleDownloadSvg}
              title="Baixar gráfico SVG"
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-[10.5px] font-medium text-neutral-600 transition-colors hover:bg-neutral-200/70 hover:text-neutral-900"
            >
              <Download className="size-3" />
              <span>SVG</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadChartCsv}
            title="Baixar dados CSV"
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-[10.5px] font-medium text-neutral-600 transition-colors hover:bg-neutral-200/70 hover:text-neutral-900"
          >
            <Download className="size-3" />
            <span>CSV</span>
          </button>
          {!inOverlay && (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              title="Expandir gráfico"
              aria-label="Expandir gráfico"
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1 text-[10.5px] font-medium text-neutral-600 transition-colors hover:bg-neutral-200/70 hover:text-neutral-900"
            >
              <Maximize2 className="size-3" />
            </button>
          )}
        </div>
      </div>

      {dataEditing && onChange && (
        <div className="space-y-3 border-b border-neutral-200/80 bg-neutral-50/60 p-3">
          <label className="flex items-center gap-2 text-[11px] font-medium text-neutral-600">
            <span className="shrink-0">Título</span>
            <input
              type="text"
              value={config?.title || ""}
              onChange={(e) => onChange({ ...config, title: e.target.value })}
              placeholder="Título do gráfico"
              className="min-w-0 flex-1 rounded-md border border-neutral-200 bg-white px-2 py-1 text-xs text-neutral-900 outline-none focus:border-neutral-400"
            />
          </label>
          <EditableGrid
            headers={[xKey, ...series]}
            rows={rows.map((r) => [xKey, ...series].map((k) => String(r[k] ?? "")))}
            onChange={handleChartGridChange}
          />
        </div>
      )}

      {summaryStats && chartType !== "table" && (
        <div className="grid grid-cols-3 gap-2 border-b border-neutral-100 bg-neutral-50/40 px-4 py-2.5">
          <div className="rounded-xl border border-neutral-200/70 bg-white px-3 py-1.5">
            <span className="block text-[10px] font-medium text-neutral-400">Total ({summaryStats.seriesName})</span>
            <span className="text-xs font-semibold text-neutral-900">{summaryStats.total}</span>
          </div>
          <div className="rounded-xl border border-neutral-200/70 bg-white px-3 py-1.5">
            <span className="block text-[10px] font-medium text-neutral-400">Média por item</span>
            <span className="text-xs font-semibold text-neutral-900">{summaryStats.avg}</span>
          </div>
          <div className="rounded-xl border border-neutral-200/70 bg-white px-3 py-1.5">
            <span className="block truncate text-[10px] font-medium text-neutral-400">
              Pico {summaryStats.maxLabel ? `· ${summaryStats.maxLabel}` : ""}
            </span>
            <span className="text-xs font-semibold text-neutral-900">{summaryStats.max}</span>
          </div>
        </div>
      )}

      {chartType === "table" ? (
        <div className="p-2">
          <DataTableBlockView
            headers={[xKey, ...series]}
            rows={rows.map((r) => [String(r[xKey]), ...series.map((s) => String(r[s]))])}
            alignments={["left", ...series.map(() => "right")]}
          />
        </div>
      ) : chartType === "pie" ? (
        <div className="p-5">
          {series.length > 1 && (
            <div className="mb-4 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-neutral-400">Métrica:</span>
              {series.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSelectedPieSeries(s)}
                  className={cn(
                    "cursor-pointer rounded-full px-2.5 py-0.5 font-medium transition-colors",
                    (selectedPieSeries || series[0]) === s
                      ? "bg-neutral-900 text-white"
                      : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          {(() => {
            const sKey = selectedPieSeries && series.includes(selectedPieSeries) ? selectedPieSeries : series[0];
            const total = Math.max(1, rows.reduce((acc, r) => acc + Math.max(0, Number(r[sKey]) || 0), 0));
            let cumulative = 0;
            const radius = 64;
            const circumference = 2 * Math.PI * radius;

            return (
              <div className="flex flex-col items-center justify-center gap-6 sm:flex-row">
                <svg ref={svgRef} viewBox="0 0 180 180" className="size-44 shrink-0">
                  {rows.map((row, idx) => {
                    const val = Math.max(0, Number(row[sKey]) || 0);
                    const frac = val / total;
                    const dash = frac * circumference;
                    const offset = -cumulative * circumference;
                    cumulative += frac;
                    return (
                      <circle
                        key={idx}
                        cx="90"
                        cy="90"
                        r={radius}
                        fill="transparent"
                        stroke={CHART_PALETTE[idx % CHART_PALETTE.length]}
                        strokeWidth={hoverIdx === idx ? 26 : 22}
                        strokeDasharray={`${dash} ${circumference}`}
                        strokeDashoffset={offset}
                        transform="rotate(-90 90 90)"
                        onMouseEnter={() => setHoverIdx(idx)}
                        onMouseLeave={() => setHoverIdx(null)}
                        className="cursor-pointer transition-all duration-150"
                      />
                    );
                  })}
                  <text x="90" y="86" textAnchor="middle" fontSize="11" fill="#737373">
                    {hoverIdx !== null && rows[hoverIdx] ? rows[hoverIdx][xKey] : "Total"}
                  </text>
                  <text x="90" y="104" textAnchor="middle" fontSize="14" fontWeight="700" fill="#171717">
                    {hoverIdx !== null && rows[hoverIdx]
                      ? Number(rows[hoverIdx][sKey] || 0).toLocaleString("pt-BR")
                      : total.toLocaleString("pt-BR")}
                  </text>
                </svg>

                <div className="grid max-h-48 w-full max-w-xs grid-cols-1 gap-1.5 overflow-y-auto text-xs">
                  {rows.map((row, idx) => {
                    const val = Math.max(0, Number(row[sKey]) || 0);
                    const pct = ((val / total) * 100).toFixed(1);
                    return (
                      <div
                        key={idx}
                        onMouseEnter={() => setHoverIdx(idx)}
                        onMouseLeave={() => setHoverIdx(null)}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 transition-colors",
                          hoverIdx === idx ? "bg-neutral-100" : "bg-neutral-50/70"
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }}
                          />
                          <span className="truncate font-medium text-neutral-800">{row[xKey]}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-neutral-600">
                          {val.toLocaleString("pt-BR")} ({pct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      ) : (
        <div className="p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              {series.map((s, sIdx) => (
                <span key={s} className="inline-flex items-center gap-1.5 font-medium text-neutral-700">
                  <span
                    className="size-2.5 rounded-xs"
                    style={{ backgroundColor: CHART_PALETTE[sIdx % CHART_PALETTE.length] }}
                  />
                  <span>{s}</span>
                </span>
              ))}
            </div>

            {hoverIdx !== null && rows[hoverIdx] && (
              <div className="rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-[11px] text-neutral-700">
                <strong className="font-semibold text-neutral-900">{rows[hoverIdx][xKey]}</strong>:{" "}
                {series
                  .map((s) => `${s} = ${Number(rows[hoverIdx][s]).toLocaleString("pt-BR")}`)
                  .join(" · ")}
              </div>
            )}
          </div>

          <svg ref={svgRef} viewBox={`0 0 ${svgW} ${svgH}`} className="h-auto w-full overflow-visible select-none">
            {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
              const y = padT + plotH * (1 - tick);
              const val = Math.round(maxVal * tick);
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    x2={svgW - padR}
                    y1={y}
                    y2={y}
                    stroke="#e5e5e5"
                    strokeDasharray={tick === 0 ? undefined : "3 3"}
                  />
                  <text x={padL - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#737373">
                    {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
                  </text>
                </g>
              );
            })}

            {chartType === "bar" &&
              rows.map((row, rIdx) => {
                const groupW = plotW / rows.length;
                const barAreaW = Math.min(48, groupW * 0.72);
                const singleBarW = Math.max(4, barAreaW / series.length - 2);
                const groupStartX = padL + rIdx * groupW + (groupW - barAreaW) / 2;

                return (
                  <g
                    key={rIdx}
                    onMouseEnter={() => setHoverIdx(rIdx)}
                    onMouseLeave={() => setHoverIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={padL + rIdx * groupW}
                      y={padT}
                      width={groupW}
                      height={plotH}
                      fill={hoverIdx === rIdx ? "#f5f5f5" : "transparent"}
                    />
                    {series.map((s, sIdx) => {
                      const val = Math.max(0, Number(row[s]) || 0);
                      const h = (val / maxVal) * plotH;
                      const x = groupStartX + sIdx * (singleBarW + 2);
                      const y = padT + plotH - h;
                      return (
                        <motion.rect
                          key={s}
                          x={x}
                          width={singleBarW}
                          rx="3"
                          fill={CHART_PALETTE[sIdx % CHART_PALETTE.length]}
                          initial={{ y: padT + plotH, height: 0 }}
                          animate={{ y, height: Math.max(1, h) }}
                          transition={{ duration: 0.6, delay: rIdx * 0.03 + sIdx * 0.02, ease: [0.22, 1, 0.36, 1] }}
                          opacity={hoverIdx === null || hoverIdx === rIdx ? 0.92 : 0.6}
                        />
                      );
                    })}
                  </g>
                );
              })}

            {(chartType === "line" || chartType === "area") &&
              series.map((s, sIdx) => {
                const color = CHART_PALETTE[sIdx % CHART_PALETTE.length];
                const points = rows.map((row, rIdx) => {
                  const x = rows.length === 1 ? padL + plotW / 2 : padL + (rIdx / (rows.length - 1)) * plotW;
                  const val = Math.max(0, Number(row[s]) || 0);
                  const y = padT + plotH - (val / maxVal) * plotH;
                  return { x, y, rIdx };
                });

                const linePath = points.map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x} ${pt.y}`).join(" ");
                const areaPath = `${linePath} L ${points[points.length - 1].x} ${padT + plotH} L ${points[0].x} ${
                  padT + plotH
                } Z`;

                return (
                  <g key={s}>
                    {chartType === "area" && <path d={areaPath} fill={color} opacity={0.14} />}
                    <motion.path
                      d={linePath}
                      fill="none"
                      stroke={color}
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      initial={{ pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.9, delay: sIdx * 0.15, ease: [0.22, 1, 0.36, 1] }}
                    />
                    {points.map((pt) => (
                      <circle
                        key={pt.rIdx}
                        cx={pt.x}
                        cy={pt.y}
                        r={hoverIdx === pt.rIdx ? 5 : 3.2}
                        fill={color}
                        stroke="#ffffff"
                        strokeWidth="1.5"
                        onMouseEnter={() => setHoverIdx(pt.rIdx)}
                        onMouseLeave={() => setHoverIdx(null)}
                        className="cursor-pointer"
                      />
                    ))}
                  </g>
                );
              })}

            {hoverIdx !== null && rows[hoverIdx] && (
              <line
                x1={
                  chartType === "bar"
                    ? padL + (hoverIdx + 0.5) * (plotW / rows.length)
                    : rows.length === 1
                    ? padL + plotW / 2
                    : padL + (hoverIdx / (rows.length - 1)) * plotW
                }
                x2={
                  chartType === "bar"
                    ? padL + (hoverIdx + 0.5) * (plotW / rows.length)
                    : rows.length === 1
                    ? padL + plotW / 2
                    : padL + (hoverIdx / (rows.length - 1)) * plotW
                }
                y1={padT}
                y2={padT + plotH}
                stroke="#a3a3a3"
                strokeDasharray="3 3"
                pointerEvents="none"
              />
            )}

            {rows.map((row, rIdx) => {
              const step = Math.max(1, Math.ceil(rows.length / 10));
              if (rIdx % step !== 0 && rIdx !== rows.length - 1) return null;
              const x =
                chartType === "bar"
                  ? padL + (rIdx + 0.5) * (plotW / rows.length)
                  : rows.length === 1
                  ? padL + plotW / 2
                  : padL + (rIdx / (rows.length - 1)) * plotW;
              const label = String(row[xKey] || "");
              return (
                <text key={rIdx} x={x} y={svgH - 14} textAnchor="middle" fontSize="10" fill="#525252">
                  {label.length > 12 ? `${label.slice(0, 11)}…` : label}
                </text>
              );
            })}
          </svg>
        </div>
      )}

      {!inOverlay && typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {expanded && (
            <motion.div
              key="chart-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setExpanded(false)}
              className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 p-4 backdrop-blur-[2px]"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 12 }}
                transition={SPRING}
                onClick={(e) => e.stopPropagation()}
                className="max-h-[92vh] w-full max-w-5xl overflow-auto rounded-3xl border border-neutral-200 bg-white p-5 shadow-2xl"
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-neutral-900">
                    <BarChart3 className="size-4" />
                    <span>{title} (tela cheia)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpanded(false)}
                    aria-label={t("data.closeExpandedChart")}
                    className="grid size-7 cursor-pointer place-items-center rounded-full text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <DataChartBlockView
                  config={config}
                  inOverlay
                  controlledType={chartType}
                  onChartTypeChange={setChartType}
                />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
});
