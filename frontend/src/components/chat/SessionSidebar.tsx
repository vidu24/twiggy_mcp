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
    <div className="flex h-full flex-col bg-[#1A0F14] text-[#FFF4E6]">
      <div className="border-b border-[#3A2630] p-3">
        <button
          type="button"
          onClick={onNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#FF5A1F] px-3 py-2.5 text-xs font-bold text-[#1F1218] shadow-lg shadow-[#FF5A1F]/20 transition hover:bg-[#ff6d38] active:scale-[0.99]"
        >
          <MessageSquarePlus className="h-4 w-4" />
          New chat
        </button>
      </div>

      <div className="scroll-pane flex-1 overflow-y-auto p-2.5">
        <div className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#FFB23F]/75">
          Recent chats
        </div>

        {loading && sessions.length === 0 ? (
          <div className="space-y-2 px-1">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton-dark h-12 rounded-xl" />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-3 py-10 text-center text-xs text-[#FFF4E6]/45">
            <MessagesSquare className="h-5 w-5 text-[#FFB23F]/40" />
            <span>Your Genie conversations will appear here</span>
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
                    className={`w-full rounded-xl px-3 py-2.5 pr-8 text-left transition ${
                      active
                        ? "bg-[#3A2630] text-[#FFF4E6] ring-1 ring-[#FFB23F]/40"
                        : "text-[#FFF4E6]/75 hover:bg-[#2A1922] hover:text-[#FFF4E6]"
                    }`}
                  >
                    <div className="truncate text-xs font-semibold">{session.title}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#FFF4E6]/45">
                      <span>{formatShortTime(session.updatedAt)}</span>
                      <span>·</span>
                      <span>{session._count.messages} msgs</span>
                      {session.pendingConfirmationId && (
                        <>
                          <span>·</span>
                          <span className="font-semibold text-[#FFB23F]">confirm</span>
                        </>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    title="Delete session"
                    aria-label={`Delete ${session.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(session.id);
                    }}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#FFF4E6]/40 opacity-0 transition hover:bg-rose-500/20 hover:text-rose-200 focus:opacity-100 group-hover:opacity-100"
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
