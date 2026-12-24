import {
  ChevronDown,
  Compass,
  Loader2,
  LocateFixed,
  LogOut,
  MapPin,
  Package,
  PanelLeft,
  ShoppingBag,
  Sparkles,
  User,
  Wand2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { friendlyErrorMessage } from "../../services/api";
import { INDIAN_CITIES, type SafeUser } from "../../types";
import { findNearestCity } from "../../utils/cities";
import { GenieEmblem } from "./GenieEmblem";

export type AppView = "genie" | "recommendations" | "discover" | "orders" | "profile" | "edit-profile";

interface NavbarProps {
  user: SafeUser;
  activeView: AppView;
  itemCount: number;
  activeOrderCount: number;
  pulseKey: number;
  showSessions: boolean;
  onToggleSessions: () => void;
  onChangeView: (view: AppView) => void;
  onUpdateLocation: (patch: { city: string; address: string }) => Promise<void>;
  onLogout: () => void;
}

const DIET_CHIP: Record<string, string> = {
  veg: "bg-[#7BE0A0]/15 text-[#7BE0A0] border-[#7BE0A0]/35",
  jain: "bg-[#7BE0A0]/15 text-[#9FF0BE] border-[#7BE0A0]/35",
  eggetarian: "bg-[#FFB23F]/15 text-[#FFB23F] border-[#FFB23F]/35",
  nonveg: "bg-[#FF5A1F]/15 text-[#FF8A5C] border-[#FF5A1F]/35",
};

const NAV_ITEMS: Array<{
  id: Exclude<AppView, "edit-profile">;
  label: string;
  icon: typeof Sparkles;
}> = [
  { id: "genie", label: "Genie", icon: Sparkles },
  { id: "recommendations", label: "For You", icon: Wand2 },
  { id: "discover", label: "Discover", icon: Compass },
  { id: "orders", label: "Orders", icon: Package },
  { id: "profile", label: "Profile", icon: User },
];

export function Navbar({
  user,
  activeView,
  itemCount,
  activeOrderCount,
  pulseKey,
  showSessions,
  onToggleSessions,
  onChangeView,
  onUpdateLocation,
  onLogout,
}: NavbarProps) {
  const [locationOpen, setLocationOpen] = useState(false);
  const [draftCity, setDraftCity] = useState(user.city);
  const [draftAddress, setDraftAddress] = useState(user.address);
  const [savingLocation, setSavingLocation] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [locationMsg, setLocationMsg] = useState<{ kind: "error" | "info"; text: string } | null>(
    null,
  );
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftCity(user.city);
    setDraftAddress(user.address);
  }, [user.city, user.address]);

  useEffect(() => {
    if (!locationOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setLocationOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLocationOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [locationOpen]);

  const handleToggleLocation = () => {
    setLocationMsg(null);
    setDraftCity(user.city);
    setDraftAddress(user.address);
    setLocationOpen((open) => !open);
  };

  const handleDetectLocation = () => {
    setLocationMsg(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationMsg({ kind: "error", text: "Geolocation is not available in this browser." });
      return;
    }
    setDetecting(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nearest = findNearestCity(pos.coords.latitude, pos.coords.longitude);
        setDraftCity(nearest.city);
        setLocationMsg({
          kind: "info",
          text: `Nearest supported city: ${nearest.city} (~${nearest.distanceKm} km away).`,
        });
        setDetecting(false);
      },
      (err) => {
        const text =
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Pick one of the 6 cities below."
            : "Could not detect location right now. Pick a city below.";
        setLocationMsg({ kind: "error", text });
        setDetecting(false);
      },
      { timeout: 8000, maximumAge: 60_000 },
    );
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocationMsg(null);
    setSavingLocation(true);
    try {
      const nextAddress = draftAddress.trim() || user.address.trim() || draftCity;
      await onUpdateLocation({ city: draftCity, address: nextAddress });
      setLocationOpen(false);
    } catch (err) {
      setLocationMsg({ kind: "error", text: friendlyErrorMessage(err) });
    } finally {
      setSavingLocation(false);
    }
  };

  const highlightedTab = activeView === "edit-profile" ? "profile" : activeView;

  return (
    <header className="relative z-40 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-[#3A2630] bg-[#1A0F14]/95 px-3 backdrop-blur-md sm:px-5">
      <div className="flex min-w-0 items-center gap-2.5">
        {activeView === "genie" && (
          <button
            type="button"
            onClick={onToggleSessions}
            title={showSessions ? "Hide sessions" : "Show sessions"}
            aria-label={showSessions ? "Hide sessions" : "Show sessions"}
            className={`hidden shrink-0 rounded-xl p-2 transition lg:inline-flex ${
              showSessions
                ? "bg-[#3A2630] text-[#FFB23F]"
                : "text-[#FFF4E6]/60 hover:bg-[#2A1922] hover:text-[#FFF4E6]"
            }`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        )}

        <button
          type="button"
          onClick={() => onChangeView("genie")}
          className="flex shrink-0 items-center gap-2.5 rounded-xl pr-1 text-left transition hover:opacity-90"
        >
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#3A2630] to-[#281820] ring-2 ring-[#FFB23F]/45 shadow-md shadow-[#FF5A1F]/15">
            <GenieEmblem className="h-6 w-6" />
          </div>
          <div className="hidden leading-none sm:block">
            <div className="font-display whitespace-nowrap text-lg tracking-tight text-[#FFF4E6]">
              Twiggy Genie
            </div>
            <div className="mt-0.5 whitespace-nowrap text-[10px] font-medium tracking-wide text-[#FFB23F]/80">
              MCP Food Companion
            </div>
          </div>
        </button>

        {/* Interactive 6-City Location Switcher */}
        <div className="relative" ref={popoverRef}>
          <button
            type="button"
            onClick={handleToggleLocation}
            aria-expanded={locationOpen}
            aria-label="Change delivery location"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#4A313E] bg-[#281820] px-3 py-1.5 text-xs font-semibold text-[#FFF4E6] transition hover:border-[#FFB23F]/60 hover:bg-[#3A2630]"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#FF5A1F]" />
            <span>{user.city}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-[#FFF4E6]/50 transition-transform ${
                locationOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {locationOpen && (
            <form
              onSubmit={(e) => void handleSaveLocation(e)}
              className="animate-fade-up fixed left-3 right-3 top-16 z-50 mt-1 rounded-2xl border border-[#4A313E] bg-[#281820] p-4 shadow-2xl shadow-black/60 sm:absolute sm:left-0 sm:right-auto sm:top-full sm:mt-2 sm:w-80"
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="font-display text-base text-[#FFF4E6]">Delivery Location</span>
                <button
                  type="button"
                  disabled={detecting}
                  onClick={handleDetectLocation}
                  className="inline-flex items-center gap-1 rounded-full bg-[#3A2630] px-2.5 py-1 text-[10px] font-semibold text-[#FFB23F] transition hover:bg-[#4A313E] disabled:opacity-60"
                >
                  {detecting ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <LocateFixed className="h-3 w-3" />
                  )}
                  Detect
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {INDIAN_CITIES.map((city) => {
                  const selected = draftCity === city;
                  return (
                    <button
                      key={city}
                      type="button"
                      onClick={() => {
                        setDraftCity(city);
                        setLocationMsg(null);
                      }}
                      className={`rounded-full border px-2 py-1.5 text-[11px] font-semibold transition ${
                        selected
                          ? "border-[#FF5A1F] bg-[#FF5A1F] text-[#1F1218]"
                          : "border-[#4A313E] bg-[#1F1218]/60 text-[#FFF4E6]/80 hover:border-[#FFB23F]/50 hover:text-[#FFF4E6]"
                      }`}
                    >
                      {city}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3">
                <label className="mb-1 block text-[11px] font-medium text-[#FFF4E6]/70">
                  Delivery Address (optional)
                </label>
                <input
                  value={draftAddress}
                  onChange={(e) => setDraftAddress(e.target.value)}
                  placeholder={`e.g. 12 Main Rd, ${draftCity}`}
                  className="w-full rounded-xl border border-[#4A313E] bg-[#1F1218] px-3 py-2 text-xs text-[#FFF4E6] placeholder:text-[#FFF4E6]/35 focus:border-[#FF5A1F] focus:outline-none"
                />
              </div>

              {locationMsg && (
                <p
                  className={`mt-2 rounded-xl px-2.5 py-1.5 text-[11px] ${
                    locationMsg.kind === "error"
                      ? "bg-rose-500/15 text-rose-200 ring-1 ring-rose-400/30"
                      : "bg-[#7BE0A0]/15 text-[#7BE0A0] ring-1 ring-[#7BE0A0]/30"
                  }`}
                >
                  {locationMsg.text}
                </p>
              )}

              <div className="mt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLocationOpen(false)}
                  className="rounded-full border border-[#4A313E] px-3 py-1.5 text-[11px] font-semibold text-[#FFF4E6]/75 hover:bg-[#3A2630]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLocation}
                  className="inline-flex items-center gap-1 rounded-full bg-[#FF5A1F] px-3.5 py-1.5 text-[11px] font-bold text-[#1F1218] hover:bg-[#ff6d38] disabled:opacity-60"
                >
                  {savingLocation && <Loader2 className="h-3 w-3 animate-spin" />}
                  Save
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Desktop primary pill navigation */}
      <nav
        aria-label="Primary navigation"
        className="hidden items-center gap-1 rounded-full border border-[#3A2630] bg-[#281820] p-1 md:flex"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = highlightedTab === item.id;
          const badge =
            item.id === "orders" ? itemCount + activeOrderCount : 0;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => onChangeView(item.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? "bg-[#FF5A1F] text-[#1F1218] shadow-sm shadow-[#FF5A1F]/30"
                  : "text-[#FFF4E6]/70 hover:bg-[#3A2630] hover:text-[#FFF4E6]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
              {badge > 0 && (
                <span
                  key={pulseKey}
                  className={`badge-pulse inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold ${
                    active ? "bg-[#1F1218] text-[#FFF4E6]" : "bg-[#FFB23F] text-[#1F1218]"
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Right actions */}
      <div className="flex shrink-0 items-center gap-2">
        <span
          className={`hidden shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize xl:inline-flex ${DIET_CHIP[user.diet] ?? ""}`}
        >
          {user.diet}
        </span>

        <button
          type="button"
          onClick={() => onChangeView("orders")}
          aria-label={`Open bag (${itemCount} items)`}
          className="relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#4A313E] bg-[#281820] px-2.5 py-1.5 text-xs font-semibold text-[#FFF4E6] transition hover:border-[#FFB23F]/60 hover:bg-[#3A2630]"
        >
          <ShoppingBag className="h-3.5 w-3.5 text-[#FFB23F]" />
          <span
            key={pulseKey}
            className="badge-pulse tabular-nums"
          >
            {itemCount}
          </span>
        </button>

        <button
          type="button"
          onClick={onLogout}
          title="Log out"
          aria-label="Log out"
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#4A313E] bg-transparent px-3 py-1.5 text-xs font-semibold text-[#FFF4E6]/80 transition hover:border-rose-400/50 hover:bg-rose-500/15 hover:text-rose-200"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Log out</span>
        </button>
      </div>
    </header>
  );
}
