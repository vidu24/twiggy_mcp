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
}

function formatJson(value: unknown): string {
  try {
    return JSON.stringify(value ?? {}, null, 2);
  } catch {
    return String(value);
  }
}

function ToolCallRow({ entry }: { entry: ToolCallTraceEntry }) {
  const [expanded, setExpanded] = useState(false);

  const isRunning = entry.status === "running";
  const isError = entry.status === "error";
  const errorCode =
    isError && entry.data && typeof entry.data.code === "string"
      ? entry.data.code
      : null;

  const badgeClasses = isRunning
    ? "border-amber-200 bg-amber-50 text-amber-800"
    : isError
      ? "border-rose-200 bg-rose-50 text-rose-800"
      : "border-emerald-200 bg-emerald-50 text-emerald-800";

  return (
    <div className={`rounded-lg border text-xs ${badgeClasses}`}>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center gap-2 px-2.5 py-2 text-left transition hover:brightness-98"
      >
        {isRunning ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-600" />
        ) : isError ? (
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
        ) : (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
        )}

        <code className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-stone-900 ring-1 ring-stone-200/70">
          {entry.name}
        </code>

        <span className="min-w-0 flex-1 truncate text-stone-700">
          {entry.summary ?? (isRunning ? "Running via /mcp..." : "")}
        </span>

        {errorCode && (
          <span className="hidden shrink-0 rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-800 sm:inline">
            {errorCode}
          </span>
        )}

        {typeof entry.durationMs === "number" && (
          <span className="shrink-0 font-mono text-[10px] text-stone-500">
            {entry.durationMs}ms
          </span>
        )}

        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-stone-500" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-stone-500" />
        )}
      </button>

      {expanded && (
        <div className="space-y-2 border-t border-black/10 bg-white/85 px-3 py-2.5 font-mono text-[11px] text-stone-800">
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-stone-500">
              Arguments
            </div>
            <pre className="scroll-pane max-h-40 overflow-auto rounded bg-stone-900 p-2 text-[11px] text-stone-100">
              {formatJson(entry.args)}
            </pre>
          </div>
          {entry.data && (
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-stone-500">
                Result
              </div>
              <pre className="scroll-pane max-h-56 overflow-auto rounded bg-stone-900 p-2 text-[11px] text-stone-100">
                {formatJson(entry.data)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ToolCallTrace({ toolCalls }: ToolCallTraceProps) {
  const [open, setOpen] = useState(true);

  if (toolCalls.length === 0) return null;

  const hasError = toolCalls.some((tc) => tc.status === "error");
  const isRunning = toolCalls.some((tc) => tc.status === "running");

  return (
    <div className="mb-2 rounded-xl border border-stone-200 bg-stone-50/90 p-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1.5 px-1 py-0.5 text-left text-[11px] font-semibold text-stone-600 hover:text-stone-900"
      >
        <Wrench className="h-3.5 w-3.5 text-orange-600" />
        <span>
          MCP Tool Trace ({toolCalls.length})
        </span>
        {isRunning && <span className="text-amber-700">· live</span>}
        {!isRunning && hasError && <span className="text-rose-700">· guardrail blocked</span>}
        <span className="ml-auto">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </span>
      </button>

      {open && (
        <div className="mt-1.5 space-y-1.5">
          {toolCalls.map((entry) => (
            <ToolCallRow key={entry.id} entry={entry} />
          ))}
        </div>
      )}
    </div>
  );
}
