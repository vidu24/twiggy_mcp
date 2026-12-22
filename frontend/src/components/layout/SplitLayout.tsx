import {
  Compass,
  MessageSquare,
  Package,
  ShoppingBag,
} from "lucide-react";
import type { ReactNode } from "react";

export type MobileTab = "chat" | "cart" | "orders" | "browse";
export type RightPanelTab = "cart" | "orders" | "browse";

interface SplitLayoutProps {
  showSessions: boolean;
  showRightPanel: boolean;
  mobileTab: MobileTab;
  rightTab: RightPanelTab;
  itemCount: number;
  activeOrderCount: number;
  pulseKey: number;
  onChangeMobileTab: (tab: MobileTab) => void;
  onChangeRightTab: (tab: RightPanelTab) => void;
  sidebar: ReactNode;
  chat: ReactNode;
  cart: ReactNode;
  orders: ReactNode;
  browse: ReactNode;
}

export function SplitLayout({
  showSessions,
  showRightPanel,
  mobileTab,
  rightTab,
  itemCount,
  activeOrderCount,
  pulseKey,
  onChangeMobileTab,
  onChangeRightTab,
  sidebar,
  chat,
  cart,
  orders,
  browse,
}: SplitLayoutProps) {
  const renderRightContent = () => {
    if (rightTab === "orders") return orders;
    if (rightTab === "browse") return browse;
    return cart;
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Mobile / tablet tab bar */}
      <nav className="flex shrink-0 border-b border-stone-200 bg-white lg:hidden">
        {(
          [
            { id: "chat", label: "Chat", icon: MessageSquare },
            { id: "cart", label: itemCount > 0 ? `Cart (${itemCount})` : "Cart", icon: ShoppingBag },
            {
              id: "orders",
              label: activeOrderCount > 0 ? `Orders (${activeOrderCount})` : "Orders",
              icon: Package,
            },
            { id: "browse", label: "Browse", icon: Compass },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mobileTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeMobileTab(tab.id)}
              className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition ${
                active
                  ? "border-orange-600 text-orange-700"
                  : "border-transparent text-stone-500 hover:text-stone-800"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span key={tab.id === "cart" ? pulseKey : undefined}>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Desktop split workspace */}
      <div className="hidden min-h-0 flex-1 lg:flex">
        {showSessions && (
          <aside className="w-64 shrink-0 border-r border-stone-200">{sidebar}</aside>
        )}

        <main className="min-w-0 flex-1">{chat}</main>

        {showRightPanel && (
          <aside className="flex w-[360px] shrink-0 flex-col border-l border-stone-200 bg-white xl:w-[400px]">
            <div className="flex shrink-0 border-b border-stone-200 bg-stone-50/70 p-1.5">
              {(
                [
                  {
                    id: "cart",
                    label: "Cart",
                    badge: itemCount,
                    badgeClass: "bg-orange-600 text-white",
                    icon: ShoppingBag,
                  },
                  {
                    id: "orders",
                    label: "Orders",
                    badge: activeOrderCount,
                    badgeClass: "bg-emerald-600 text-white",
                    icon: Package,
                  },
                  { id: "browse", label: "Browse", badge: 0, badgeClass: "", icon: Compass },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = rightTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onChangeRightTab(tab.id)}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-white text-stone-900 shadow-xs ring-1 ring-stone-200/80"
                        : "text-stone-500 hover:text-stone-800"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                    {tab.badge > 0 && (
                      <span
                        key={tab.id === "cart" ? pulseKey : undefined}
                        className={`badge-pulse inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold ${tab.badgeClass}`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="min-h-0 flex-1">{renderRightContent()}</div>
          </aside>
        )}
      </div>

      {/* Mobile / tablet active view */}
      <div className="min-h-0 flex-1 lg:hidden">
        {mobileTab === "chat" && chat}
        {mobileTab === "cart" && cart}
        {mobileTab === "orders" && orders}
        {mobileTab === "browse" && browse}
      </div>
    </div>
  );
}
