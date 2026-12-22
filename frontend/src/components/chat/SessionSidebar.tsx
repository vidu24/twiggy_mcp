import { MessageSquarePlus, MessagesSquare, Trash2 } from "lucide-react";
import type { ChatSessionSummary } from "../../types";

interface SessionSidebarProps {
  sessions: ChatSessionSummary[];
  activeSessionId: string | null;
  loading: boolean;
  onNewChat: () => void;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
}

function formatShortTime(iso: string): string {
  try {
    const date = new Date(iso);
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export function SessionSidebar({
  sessions,
  activeSessionId,
  loading,
  onNewChat,
  onSelectSession,
  onDeleteSession,
}: SessionSidebarProps) {
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="border-b border-stone-200 p-3">
        <button
          type="button"
          onClick={onNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-3 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-orange-700"
        >
          <MessageSquarePlus className="h-4 w-4" />
          New Chat
        </button>
      </div>

      <div className="scroll-pane flex-1 overflow-y-auto p-2">
        <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
          Sessions
        </div>

        {loading && sessions.length === 0 ? (
          <div className="px-2 py-4 text-center text-xs text-stone-400">Loading chats...</div>
        ) : sessions.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 px-3 py-8 text-center text-xs text-stone-400">
            <MessagesSquare className="h-5 w-5 text-stone-300" />
            <span>Your conversations appear here</span>
          </div>
        ) : (
          <ul className="space-y-1">
            {sessions.map((session) => {
              const active = session.id === activeSessionId;
              return (
                <li key={session.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => onSelectSession(session.id)}
                    className={`w-full rounded-xl px-2.5 py-2 pr-8 text-left transition ${
                      active
                        ? "bg-orange-50 text-orange-950 ring-1 ring-orange-200"
                        : "text-stone-700 hover:bg-stone-100"
                    }`}
                  >
                    <div className="truncate text-xs font-semibold">{session.title}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-stone-400">
                      <span>{formatShortTime(session.updatedAt)}</span>
                      <span>·</span>
                      <span>{session._count.messages} msgs</span>
                      {session.pendingConfirmationId && (
                        <>
                          <span>·</span>
                          <span className="font-semibold text-amber-600">awaiting yes</span>
                        </>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    title="Delete session"
                    aria-label="Delete session"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(session.id);
                    }}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-stone-400 opacity-0 transition hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
