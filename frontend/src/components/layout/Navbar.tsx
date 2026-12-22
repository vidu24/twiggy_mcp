import {
  ChefHat,
  LogOut,
  MapPin,
  PanelLeft,
  PanelRight,
  UserCog,
} from "lucide-react";
import type { SafeUser } from "../../types";

interface NavbarProps {
  user: SafeUser;
  itemCount: number;
  pulseKey: number;
  showSessions: boolean;
  showRightPanel: boolean;
  onToggleSessions: () => void;
  onToggleRightPanel: () => void;
  onOpenProfile: () => void;
  onLogout: () => void;
}

const DIET_CHIP: Record<string, string> = {
  veg: "bg-emerald-50 text-emerald-800 border-emerald-200",
  jain: "bg-teal-50 text-teal-800 border-teal-200",
  eggetarian: "bg-amber-50 text-amber-800 border-amber-200",
  nonveg: "bg-rose-50 text-rose-800 border-rose-200",
};

export function Navbar({
  user,
  itemCount,
  pulseKey,
  showSessions,
  showRightPanel,
  onToggleSessions,
  onToggleRightPanel,
  onOpenProfile,
  onLogout,
}: NavbarProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-stone-200 bg-white px-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleSessions}
          title={showSessions ? "Hide sessions" : "Show sessions"}
          className={`hidden rounded-lg p-1.5 transition lg:inline-flex ${
            showSessions
              ? "bg-orange-50 text-orange-700"
              : "text-stone-500 hover:bg-stone-100"
          }`}
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-600 text-white shadow-xs">
            <ChefHat className="h-4.5 w-4.5" />
          </div>
          <div className="hidden leading-tight sm:block">
            <div className="text-sm font-extrabold tracking-tight text-stone-900">
              Twiggy Genie
            </div>
            <div className="text-[10px] font-medium text-stone-400">MCP Food Agent</div>
          </div>
        </div>

        <div className="ml-1 flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] font-medium text-stone-700">
            <MapPin className="h-3 w-3 text-orange-600" />
            {user.city}
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${DIET_CHIP[user.diet] ?? ""}`}
          >
            {user.diet}
          </span>
          {user.allergens.slice(0, 2).map((allergen) => (
            <span
              key={allergen}
              className="hidden rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 md:inline-flex"
            >
              No {allergen.replace("_", " ")}
            </span>
          ))}
          {user.allergens.length > 2 && (
            <span className="hidden rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 md:inline-flex">
              +{user.allergens.length - 2}
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenProfile}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
        >
          <UserCog className="h-3.5 w-3.5 text-stone-500" />
          <span className="hidden sm:inline">Profile</span>
        </button>

        <button
          type="button"
          onClick={onToggleRightPanel}
          title={showRightPanel ? "Hide side panel" : "Show side panel"}
          className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition lg:inline-flex ${
            showRightPanel
              ? "border-orange-200 bg-orange-50 text-orange-800"
              : "border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
          }`}
        >
          <PanelRight className="h-3.5 w-3.5" />
          {itemCount > 0 && (
            <span
              key={pulseKey}
              className="badge-pulse inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-orange-600 px-1 text-[10px] font-bold text-white"
            >
              {itemCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onLogout}
          title="Log out"
          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Log out</span>
        </button>
      </div>
    </header>
  );
}
