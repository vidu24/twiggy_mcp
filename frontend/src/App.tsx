import { ChefHat, Loader2 } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { AuthScreen } from "./components/auth/AuthScreen";
import { ProfileModal } from "./components/auth/ProfileModal";
import { BrowsePanel } from "./components/browse/BrowsePanel";
import { LiveCartPanel } from "./components/cart/LiveCartPanel";
import { OrderStatusTracker } from "./components/cart/OrderStatusTracker";
import { ChatWindow } from "./components/chat/ChatWindow";
import { SessionSidebar } from "./components/chat/SessionSidebar";
import { Navbar } from "./components/layout/Navbar";
import {
  type MobileTab,
  type RightPanelTab,
  SplitLayout,
} from "./components/layout/SplitLayout";
import { type UpdateProfilePayload, useAuth } from "./hooks/useAuth";
import { useCart } from "./hooks/useCart";
import { useChatStream } from "./hooks/useChatStream";
import { useOrders } from "./hooks/useOrders";
import type { OrderUpdateEvent } from "./types";

export default function App() {
  const auth = useAuth();
  const cart = useCart(auth.token);

  const appendOrderCardRef = useRef<(event: OrderUpdateEvent) => void>(() => {});

  const handleOrderStatusChange = useCallback((event: OrderUpdateEvent) => {
    appendOrderCardRef.current(event);
  }, []);

  const orders = useOrders(auth.token, handleOrderStatusChange);

  const chat = useChatStream({
    token: auth.token,
    onCartUpdated: cart.applyCartFromStream,
    onOrderPlaced: () => {
      void orders.refreshOrders();
    },
  });

  appendOrderCardRef.current = chat.appendOrderUpdateCard;

  const [showSessions, setShowSessions] = useState(true);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [mobileTab, setMobileTab] = useState<MobileTab>("chat");
  const [rightTab, setRightTab] = useState<RightPanelTab>("cart");
  const [profileOpen, setProfileOpen] = useState(false);
  const [highlightedOrderId, setHighlightedOrderId] = useState<string | null>(null);

  if (auth.initializing) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#FAFAF9]">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-600 text-white shadow-md">
          <ChefHat className="h-6 w-6" />
        </div>
        <div className="flex items-center gap-2 text-sm font-medium text-stone-600">
          <Loader2 className="h-4 w-4 animate-spin text-orange-600" />
          <span>Restoring your kitchen...</span>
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
      />
    );
  }

  const user = auth.user;
  const token = auth.token;

  const handleSaveProfile = async (patch: UpdateProfilePayload) => {
    await auth.updateProfile(patch);
    await Promise.all([cart.refreshCart(), chat.refreshMemory()]);
  };

  const handlePreviewWithGenie = () => {
    setMobileTab("chat");
    void chat.sendMessage("Preview my order");
  };

  const openOrdersPanel = (orderId?: string) => {
    setShowRightPanel(true);
    setRightTab("orders");
    setMobileTab("orders");
    void orders.refreshOrders();
    if (orderId) {
      setHighlightedOrderId(orderId);
      setTimeout(() => {
        setHighlightedOrderId((curr) => (curr === orderId ? null : curr));
      }, 2500);
    }
  };

  return (
    <div className="flex h-full flex-col bg-[#FAFAF9]">
      <Navbar
        user={user}
        itemCount={cart.itemCount}
        pulseKey={cart.pulseKey}
        showSessions={showSessions}
        showRightPanel={showRightPanel}
        onToggleSessions={() => setShowSessions((v) => !v)}
        onToggleRightPanel={() => setShowRightPanel((v) => !v)}
        onOpenProfile={() => setProfileOpen(true)}
        onLogout={() => auth.logout()}
      />

      <SplitLayout
        showSessions={showSessions}
        showRightPanel={showRightPanel}
        mobileTab={mobileTab}
        rightTab={rightTab}
        itemCount={cart.itemCount}
        activeOrderCount={orders.activeOrderCount}
        pulseKey={cart.pulseKey}
        onChangeMobileTab={setMobileTab}
        onChangeRightTab={setRightTab}
        sidebar={
          <SessionSidebar
            sessions={chat.sessions}
            activeSessionId={chat.activeSessionId}
            loading={chat.sessionsLoading}
            onNewChat={() => {
              chat.startNewChat();
              setMobileTab("chat");
            }}
            onSelectSession={(id) => {
              void chat.loadSession(id);
              setMobileTab("chat");
            }}
            onDeleteSession={(id) => void chat.deleteSession(id)}
          />
        }
        chat={
          <ChatWindow
            user={user}
            memory={chat.memory}
            messages={chat.messages}
            streaming={chat.streaming}
            liveStatusText={chat.liveStatusText}
            error={chat.error}
            onDismissError={chat.clearError}
            onSendMessage={(text) => void chat.sendMessage(text)}
            onStopStreaming={chat.stopStreaming}
            onOpenOrders={openOrdersPanel}
          />
        }
        cart={
          <LiveCartPanel
            cart={cart.cart}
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
        }
        orders={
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
          />
        }
        browse={
          <BrowsePanel
            token={token}
            user={user}
            cartMutating={cart.mutating}
            onAddToCart={cart.addItem}
          />
        }
      />

      {profileOpen && (
        <ProfileModal
          user={user}
          onClose={() => setProfileOpen(false)}
          onSave={handleSaveProfile}
        />
      )}
    </div>
  );
}
