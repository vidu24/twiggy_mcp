import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import type { ToolCallTraceEntry } from "../../types";

interface ToolCallTraceProps {
  toolCalls: ToolCallTraceEntry[];
  variant?: "light" | "dark";
}

function formatJson(value: unknown): string {
  try {
    return JSON.stringify(value ?? {}, null, 2);
  } catch {
    return String(value);
  }
}

function ToolCallRow({
  entry,
  variant = "dark",
}: {
  entry: ToolCallTraceEntry;
  variant?: "light" | "dark";
}) {
  const [expanded, setExpanded] = useState(false);

  const isRunning = entry.status === "running";
  const isError = entry.status === "error";
  const errorCode =
    isError && entry.data && typeof entry.data.code === "string"
      ? entry.data.code
      : null;

  const badgeClasses =
    variant === "dark"
      ? isRunning
        ? "border-[#FFB23F]/40 bg-[#FFB23F]/10 text-[#FFD99A]"
        : isError
          ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
          : "border-[#7BE0A0]/30 bg-[#7BE0A0]/10 text-[#B8F2CC]"
      : isRunning
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : isError
          ? "border-rose-200 bg-rose-50 text-rose-800"
          : "border-emerald-200 bg-emerald-50 text-emerald-800";

  return (
    <div className={`rounded-xl border text-xs transition ${badgeClasses}`}>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full items-center gap-2 px-2.5 py-2 text-left transition hover:brightness-105"
      >
        {isRunning ? (
          <Loader2
            className={`h-3.5 w-3.5 shrink-0 animate-spin ${variant === "dark" ? "text-[#FFB23F]" : "text-amber-600"}`}
          />
        ) : isError ? (
          <AlertTriangle
            className={`h-3.5 w-3.5 shrink-0 ${variant === "dark" ? "text-rose-300" : "text-rose-600"}`}
          />
        ) : (
          <CheckCircle2
            className={`h-3.5 w-3.5 shrink-0 ${variant === "dark" ? "text-[#7BE0A0]" : "text-emerald-600"}`}
          />
        )}

        <code
          className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
            variant === "dark"
              ? "bg-[#1F1218]/90 text-[#FFF4E6] ring-1 ring-white/10"
              : "bg-white/80 text-stone-900 ring-1 ring-stone-200/70"
          }`}
        >
          {entry.name}
        </code>

        <span
          className={`min-w-0 flex-1 truncate ${variant === "dark" ? "text-[#FFF4E6]/85" : "text-stone-700"}`}
        >
          {entry.summary ?? (isRunning ? "Running via /mcp..." : "")}
        </span>

        {errorCode && (
          <span
            className={`hidden shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold sm:inline ${
              variant === "dark"
                ? "bg-rose-500/25 text-rose-100"
                : "bg-rose-100 text-rose-800"
            }`}
          >
            {errorCode}
          </span>
        )}

        {typeof entry.durationMs === "number" && (
          <span
            className={`shrink-0 font-mono text-[10px] ${variant === "dark" ? "text-[#FFF4E6]/55" : "text-stone-500"}`}
          >
            {entry.durationMs}ms
          </span>
        )}

        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-70" />
        )}
      </button>

      {expanded && (
        <div
          className={`space-y-2 border-t px-3 py-2.5 font-mono text-[11px] ${
            variant === "dark"
              ? "border-white/10 bg-[#1A0F14]/80 text-[#FFF4E6]"
              : "border-black/10 bg-white/85 text-stone-800"
          }`}
        >
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide opacity-60">
              Arguments
            </div>
            <pre className="scroll-pane max-h-40 overflow-auto rounded-lg bg-[#140B10] p-2 text-[11px] text-[#FFF4E6]/90 ring-1 ring-white/10">
              {formatJson(entry.args)}
            </pre>
          </div>
          {entry.data && (
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide opacity-60">
                Result
              </div>
              <pre className="scroll-pane max-h-56 overflow-auto rounded-lg bg-[#140B10] p-2 text-[11px] text-[#FFF4E6]/90 ring-1 ring-white/10">
                {formatJson(entry.data)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ToolCallTrace({ toolCalls, variant = "dark" }: ToolCallTraceProps) {
  const [open, setOpen] = useState(false);

  if (toolCalls.length === 0) return null;

  const hasError = toolCalls.some((tc) => tc.status === "error");
  const isRunning = toolCalls.some((tc) => tc.status === "running");
  const defaultOpen = open || isRunning || hasError;

  return (
    <div
      className={`mb-2.5 rounded-2xl border p-2 ${
        variant === "dark"
          ? "border-[#4A313E]/80 bg-[#281820]/90"
          : "border-stone-200 bg-stone-50/90"
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={defaultOpen}
        className={`flex w-full items-center gap-1.5 px-1 py-0.5 text-left text-[11px] font-semibold ${
          variant === "dark"
            ? "text-[#FFF4E6]/75 hover:text-[#FFF4E6]"
            : "text-stone-600 hover:text-stone-900"
        }`}
      >
        <Wrench className="h-3.5 w-3.5 text-[#FF5A1F]" />
        <span>MCP Tool Trace ({toolCalls.length})</span>
        {isRunning && <span className="text-[#FFB23F]">· live</span>}
        {!isRunning && hasError && <span className="text-rose-300">· guardrail blocked</span>}
        <span className="ml-auto">
          {defaultOpen ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </span>
      </button>

      {defaultOpen && (
        <div className="mt-1.5 space-y-1.5">
          {toolCalls.map((entry) => (
            <ToolCallRow key={entry.id} entry={entry} variant={variant} />
          ))}
        </div>
      )}
    </div>
  );
}
