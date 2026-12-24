import {
  ChefHat,
  Compass,
  Loader2,
  Package,
  ShoppingBag,
  Sparkles,
  User,
  Wand2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AuthScreen } from "./components/auth/AuthScreen";
import { EditProfileView } from "./components/auth/EditProfileView";
import { ProfileView } from "./components/auth/ProfileView";
import { BrowsePanel } from "./components/browse/BrowsePanel";
import { RecommendationsView } from "./components/browse/RecommendationsView";
import { LiveCartPanel } from "./components/cart/LiveCartPanel";
import { OrderDetailView } from "./components/cart/OrderDetailView";
import { OrderStatusTracker } from "./components/cart/OrderStatusTracker";
import { ChatWindow } from "./components/chat/ChatWindow";
import { SessionSidebar } from "./components/chat/SessionSidebar";
import { type AppView, Navbar } from "./components/layout/Navbar";
import { type UpdateProfilePayload, useAuth } from "./hooks/useAuth";
import { useCart } from "./hooks/useCart";
import { useChatStream } from "./hooks/useChatStream";
import { useOrders } from "./hooks/useOrders";
import type { OrderUpdateEvent, SafeUser } from "./types";

interface RouteState {
  view: AppView;
  orderId: string | null;
}

function routeToPath(route: RouteState): string {
  if (route.view === "orders" && route.orderId) {
    return `/orders/${encodeURIComponent(route.orderId)}`;
  }
  switch (route.view) {
    case "recommendations":
      return "/for-you";
    case "discover":
      return "/discover";
    case "orders":
      return "/orders";
    case "profile":
      return "/profile";
    case "edit-profile":
      return "/profile/edit";
    case "genie":
    default:
      return "/genie";
  }
}

function parseRouteFromPath(pathname: string): RouteState {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/for-you") return { view: "recommendations", orderId: null };
  if (clean === "/discover") return { view: "discover", orderId: null };
  if (clean === "/orders") return { view: "orders", orderId: null };
  if (clean.startsWith("/orders/")) {
    const id = decodeURIComponent(clean.slice("/orders/".length)).trim();
    if (id) return { view: "orders", orderId: id };
    return { view: "orders", orderId: null };
  }
  if (clean === "/profile/edit") return { view: "edit-profile", orderId: null };
  if (clean === "/profile") return { view: "profile", orderId: null };
  return { view: "genie", orderId: null };
}

interface AuthenticatedWorkspaceProps {
  token: string;
  user: SafeUser;
  onUpdateProfile: (patch: UpdateProfilePayload) => Promise<SafeUser>;
  onLogout: () => void;
}

function AuthenticatedWorkspace({
  token,
  user,
  onUpdateProfile,
  onLogout,
}: AuthenticatedWorkspaceProps) {
  const cart = useCart(token);

  const appendOrderCardRef = useRef<(event: OrderUpdateEvent) => void>(() => {});

  const handleOrderStatusChange = useCallback((event: OrderUpdateEvent) => {
    appendOrderCardRef.current(event);
  }, []);

  const orders = useOrders(token, handleOrderStatusChange);

  const chat = useChatStream({
    token,
    onCartUpdated: cart.applyCartFromStream,
    onOrderPlaced: () => {
      void orders.refreshOrders();
    },
  });

  appendOrderCardRef.current = chat.appendOrderUpdateCard;

  const [route, setRoute] = useState<RouteState>(() =>
    parseRouteFromPath(window.location.pathname),
  );
  const [showSessions, setShowSessions] = useState(true);
  const [genieSideTab, setGenieSideTab] = useState<"cart" | "orders">("cart");
  const [mobileOrdersTab, setMobileOrdersTab] = useState<"cart" | "orders">("cart");
  const [highlightedOrderId, setHighlightedOrderId] = useState<string | null>(null);
  const [profileSavedNotice, setProfileSavedNotice] = useState(false);

  const historyDepthRef = useRef(0);
  const activeView = route.view;
  const selectedOrderId = route.orderId;

  const navigate = useCallback((next: RouteState, mode: "push" | "replace" = "push") => {
    const targetPath = routeToPath(next);
    const currentPath = window.location.pathname;
    if (next.view !== "profile") {
      setProfileSavedNotice(false);
    }
    setRoute(next);

    if (currentPath !== targetPath) {
      if (mode === "replace") {
        window.history.replaceState({ twiggyRoute: next }, "", targetPath);
      } else {
        historyDepthRef.current += 1;
        window.history.pushState({ twiggyRoute: next }, "", targetPath);
      }
    }
  }, []);

  // Normalize initial "/" -> "/genie" so browser Back stays cleanly inside the SPA.
  useEffect(() => {
    const initial = parseRouteFromPath(window.location.pathname);
    const canonical = routeToPath(initial);
    if (window.location.pathname !== canonical) {
      window.history.replaceState({ twiggyRoute: initial }, "", canonical);
    }

    const onPopState = () => {
      historyDepthRef.current = Math.max(0, historyDepthRef.current - 1);
      const next = parseRouteFromPath(window.location.pathname);
      setRoute(next);
      if (next.view !== "profile") {
        setProfileSavedNotice(false);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const goBackOr = useCallback(
    (fallback: RouteState) => {
      if (historyDepthRef.current > 0) {
        window.history.back();
      } else {
        navigate(fallback, "replace");
      }
    },
    [navigate],
  );

  const handleSaveProfile = async (patch: UpdateProfilePayload) => {
    await onUpdateProfile(patch);
    await Promise.all([cart.refreshCart(), chat.refreshMemory()]);
    setProfileSavedNotice(true);
    navigate({ view: "profile", orderId: null }, "replace");
  };

  const handleUpdateLocation = async (patch: { city: string; address: string }) => {
    await onUpdateProfile(patch);
    await Promise.all([cart.refreshCart(), chat.refreshMemory()]);
  };

  const handlePreviewWithGenie = () => {
    navigate({ view: "genie", orderId: null });
    void chat.sendMessage("Preview my order");
  };

  const openOrderDetail = (orderId: string) => {
    void orders.refreshOrders();
    setHighlightedOrderId(orderId);
    setGenieSideTab("orders");
    setMobileOrdersTab("orders");
    navigate({ view: "orders", orderId });
  };

  const openOrdersView = (orderId?: string) => {
    if (orderId) {
      openOrderDetail(orderId);
      return;
    }
    setGenieSideTab("orders");
    setMobileOrdersTab("orders");
    void orders.refreshOrders();
    navigate({ view: "orders", orderId: null });
  };

  const handleAskGenieFromElsewhere = (prompt: string) => {
    navigate({ view: "genie", orderId: null });
    void chat.sendMessage(prompt);
  };

  const handleChangeView = (view: AppView) => {
    navigate({ view, orderId: null });
  };

  const mobileHighlight = activeView === "edit-profile" ? "profile" : activeView;

  return (
    <div className="flex h-full flex-col bg-[#1F1218] text-[#FFF4E6]">
      <Navbar
        user={user}
        activeView={activeView}
        itemCount={cart.itemCount}
        activeOrderCount={orders.activeOrderCount}
        pulseKey={cart.pulseKey}
        showSessions={showSessions}
        onToggleSessions={() => setShowSessions((v) => !v)}
        onChangeView={handleChangeView}
        onUpdateLocation={handleUpdateLocation}
        onLogout={onLogout}
      />

      {/* Main Content Area */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {activeView === "genie" && (
          <div className="flex h-full min-h-0">
            {showSessions && (
              <aside className="hidden w-64 shrink-0 border-r border-[#3A2630] lg:block">
                <SessionSidebar
                  sessions={chat.sessions}
                  activeSessionId={chat.activeSessionId}
                  loading={chat.sessionsLoading}
                  onNewChat={() => chat.startNewChat()}
                  onSelectSession={(id) => void chat.loadSession(id)}
                  onDeleteSession={(id) => void chat.deleteSession(id)}
                />
              </aside>
            )}

            <main className="min-w-0 flex-1">
              <ChatWindow
                user={user}
                memory={chat.memory}
                messages={chat.messages}
                streaming={chat.streaming}
                liveStatusText={chat.liveStatusText}
                error={chat.error}
                onDismissError={chat.clearError}
                onSendMessage={(text, options) => void chat.sendMessage(text, options)}
                onStopStreaming={chat.stopStreaming}
                onOpenOrders={openOrdersView}
                onAddDish={(dishId) => cart.addItem(dishId, 1, false)}
              />
            </main>

            {/* Right Live Bag / Orders Rail inside Genie view on large screens */}
            <aside className="hidden w-[360px] shrink-0 flex-col border-l border-[#3A2630] bg-[#1F1218] xl:flex xl:w-[390px]">
              <div className="flex shrink-0 gap-1 border-b border-[#3A2630] bg-[#1A0F14] p-2">
                <button
                  type="button"
                  onClick={() => setGenieSideTab("cart")}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-bold transition ${
                    genieSideTab === "cart"
                      ? "bg-[#3A2630] text-[#FFF4E6]"
                      : "text-[#FFF4E6]/55 hover:text-[#FFF4E6]"
                  }`}
                >
                  <ShoppingBag className="h-3.5 w-3.5 text-[#FFB23F]" />
                  <span>Bag</span>
                  {cart.itemCount > 0 && (
                    <span
                      key={cart.pulseKey}
                      className="badge-pulse rounded-full bg-[#FF5A1F] px-1.5 text-[10px] font-bold text-[#1F1218]"
                    >
                      {cart.itemCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setGenieSideTab("orders")}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-1.5 text-xs font-bold transition ${
                    genieSideTab === "orders"
                      ? "bg-[#3A2630] text-[#FFF4E6]"
                      : "text-[#FFF4E6]/55 hover:text-[#FFF4E6]"
                  }`}
                >
                  <Package className="h-3.5 w-3.5 text-[#7BE0A0]" />
                  <span>Orders</span>
                  {orders.activeOrderCount > 0 && (
                    <span className="rounded-full bg-[#7BE0A0] px-1.5 text-[10px] font-bold text-[#1F1218]">
                      {orders.activeOrderCount}
                    </span>
                  )}
                </button>
              </div>
              <div className="min-h-0 flex-1">
                {genieSideTab === "cart" ? (
                  <LiveCartPanel
                    cart={cart.cart}
                    userCity={user.city}
                    loading={cart.loading}
                    mutating={cart.mutating}
                    error={cart.error}
                    streamingChat={chat.streaming}
                    onDismissError={cart.clearError}
                    onUpdateQty={(dishId, qty) => void cart.updateQuantity(dishId, qty)}
                    onRemoveItem={(dishId) => void cart.removeItem(dishId)}
                    onClearCart={() => void cart.clearCart()}
                    onPreviewWithGenie={handlePreviewWithGenie}
                  />
                ) : (
                  <OrderStatusTracker
                    orders={orders.orders}
                    highlightedOrderId={highlightedOrderId}
                    loading={orders.loading}
                    busyOrderId={orders.busyOrderId}
                    error={orders.error}
                    onDismissError={orders.clearError}
                    onRefresh={() => void orders.refreshOrders()}
                    onAdvance={(orderId) => void orders.advanceOrder(orderId)}
                    onCancel={(orderId) => void orders.cancelOrder(orderId)}
                    onSelectOrder={openOrderDetail}
                  />
                )}
              </div>
            </aside>
          </div>
        )}

        {activeView === "recommendations" && (
          <main className="h-full">
            <RecommendationsView
              token={token}
              user={user}
              cart={cart.cart}
              memory={chat.memory}
              cartMutating={cart.mutating}
              onAddToCart={cart.addItem}
              onAskGenie={handleAskGenieFromElsewhere}
              onOpenBag={() => navigate({ view: "orders", orderId: null })}
            />
          </main>
        )}

        {activeView === "discover" && (
          <main className="h-full">
            <BrowsePanel
              token={token}
              user={user}
              cartMutating={cart.mutating}
              onAddToCart={cart.addItem}
            />
          </main>
        )}

        {activeView === "orders" && selectedOrderId && (
          <main className="h-full">
            <OrderDetailView
              order={orders.orders.find((o) => o.id === selectedOrderId) ?? null}
              loading={orders.loading}
              busy={orders.busyOrderId === selectedOrderId}
              error={orders.error}
              onDismissError={orders.clearError}
              onBack={() => goBackOr({ view: "orders", orderId: null })}
              onAdvance={(orderId) => void orders.advanceOrder(orderId)}
              onCancel={(orderId) => void orders.cancelOrder(orderId)}
            />
          </main>
        )}

        {activeView === "orders" && !selectedOrderId && (
          <main className="flex h-full flex-col bg-[#1F1218]">
            {/* Mobile Bag / Live Orders switcher */}
            <div className="flex shrink-0 gap-1 border-b border-[#3A2630] bg-[#1A0F14] p-2 md:hidden">
              <button
                type="button"
                onClick={() => setMobileOrdersTab("cart")}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-xs font-bold transition ${
                  mobileOrdersTab === "cart"
                    ? "bg-[#FF5A1F] text-[#1F1218]"
                    : "text-[#FFF4E6]/65 hover:text-[#FFF4E6]"
                }`}
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>Bag ({cart.itemCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileOrdersTab("orders")}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2 text-xs font-bold transition ${
                  mobileOrdersTab === "orders"
                    ? "bg-[#FF5A1F] text-[#1F1218]"
                    : "text-[#FFF4E6]/65 hover:text-[#FFF4E6]"
                }`}
              >
                <Package className="h-3.5 w-3.5" />
                <span>Live Orders ({orders.orders.length})</span>
              </button>
            </div>

            <div className="mx-auto grid min-h-0 w-full max-w-6xl flex-1 gap-0 pb-16 md:grid-cols-12 md:divide-x md:divide-[#3A2630] md:pb-0">
              <section
                className={`min-h-0 overflow-hidden md:col-span-5 md:block ${
                  mobileOrdersTab === "cart" ? "block" : "hidden"
                }`}
              >
                <LiveCartPanel
                  cart={cart.cart}
                  userCity={user.city}
                  loading={cart.loading}
                  mutating={cart.mutating}
                  error={cart.error}
                  streamingChat={chat.streaming}
                  onDismissError={cart.clearError}
                  onUpdateQty={(dishId, qty) => void cart.updateQuantity(dishId, qty)}
                  onRemoveItem={(dishId) => void cart.removeItem(dishId)}
                  onClearCart={() => void cart.clearCart()}
                  onPreviewWithGenie={handlePreviewWithGenie}
                />
              </section>
              <section
                className={`min-h-0 overflow-hidden md:col-span-7 md:block ${
                  mobileOrdersTab === "orders" ? "block" : "hidden"
                }`}
              >
                <OrderStatusTracker
                  orders={orders.orders}
                  highlightedOrderId={highlightedOrderId}
                  loading={orders.loading}
                  busyOrderId={orders.busyOrderId}
                  error={orders.error}
                  onDismissError={orders.clearError}
                  onRefresh={() => void orders.refreshOrders()}
                  onAdvance={(orderId) => void orders.advanceOrder(orderId)}
                  onCancel={(orderId) => void orders.cancelOrder(orderId)}
                  onSelectOrder={openOrderDetail}
                />
              </section>
            </div>
          </main>
        )}

        {activeView === "profile" && (
          <main className="h-full">
            <ProfileView
              user={user}
              orders={orders.orders}
              memory={chat.memory}
              savedNotice={profileSavedNotice}
              onDismissSavedNotice={() => setProfileSavedNotice(false)}
              onEditProfile={() => {
                setProfileSavedNotice(false);
                navigate({ view: "edit-profile", orderId: null });
              }}
              onOpenOrder={openOrderDetail}
              onOpenGenie={() => navigate({ view: "genie", orderId: null })}
              onLogout={onLogout}
            />
          </main>
        )}

        {activeView === "edit-profile" && (
          <main className="h-full">
            <EditProfileView
              user={user}
              onCancel={() => goBackOr({ view: "profile", orderId: null })}
              onSave={handleSaveProfile}
            />
          </main>
        )}
      </div>

      {/* Floating Bottom Mobile Navigation Pill (PDF Page 9) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-3 left-3 right-3 z-40 flex items-center justify-around rounded-full border border-[#4A313E] bg-[#281820]/95 px-2 py-2 shadow-2xl shadow-black/60 backdrop-blur-md md:hidden"
      >
        {(
          [
            { id: "discover", label: "Discover", icon: Compass },
            { id: "recommendations", label: "For You", icon: Wand2 },
            { id: "genie", label: "Genie", icon: Sparkles },
            { id: "orders", label: "Orders", icon: Package },
            { id: "profile", label: "Profile", icon: User },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mobileHighlight === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => handleChangeView(tab.id)}
              className={`relative flex flex-col items-center gap-0.5 rounded-full px-3 py-1 text-[10px] font-bold transition ${
                active ? "text-[#FFB23F]" : "text-[#FFF4E6]/55 hover:text-[#FFF4E6]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {tab.id === "orders" && cart.itemCount + orders.activeOrderCount > 0 && (
                <span className="absolute right-1.5 top-0 h-2 w-2 rounded-full bg-[#FF5A1F]" />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default function App() {
  const auth = useAuth();

  if (auth.initializing) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-[#1F1218]">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#FF5A1F] text-[#1F1218] shadow-xl shadow-[#FF5A1F]/25">
          <ChefHat className="h-7 w-7" />
        </div>
        <div className="flex items-center gap-2 text-sm font-medium text-[#FFF4E6]/80">
          <Loader2 className="h-4 w-4 animate-spin text-[#FFB23F]" />
          <span>Warming up your kitchen...</span>
        </div>
      </div>
    );
  }

  if (!auth.token || !auth.user) {
    return (
      <AuthScreen
        notice={auth.authNotice}
        onDismissNotice={auth.clearAuthNotice}
        onLogin={auth.login}
        onSignup={auth.signup}
        onGoogleLogin={auth.loginWithGoogle}
      />
    );
  }

  return (
    <AuthenticatedWorkspace
      key={`${auth.user.id}:${auth.token}`}
      token={auth.token}
      user={auth.user}
      onUpdateProfile={auth.updateProfile}
      onLogout={() => {
        window.history.replaceState(null, "", "/");
        auth.logout();
      }}
    />
  );
}
