import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, friendlyErrorMessage } from "../services/api";
import { streamSse } from "../services/sse";
import type { Order, OrderStatus, OrderUpdateEvent } from "../types";

const TERMINAL_STATUSES = new Set<OrderStatus>(["DELIVERED", "CANCELLED"]);

export function useOrders(
  token: string | null,
  onOrderStatusChange?: (event: OrderUpdateEvent) => void,
) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const streamsRef = useRef<Map<string, AbortController>>(new Map());
  const lastStatusRef = useRef<Map<string, OrderStatus>>(new Map());
  const tokenRef = useRef<string | null>(token);
  tokenRef.current = token;
  const statusCallbackRef = useRef(onOrderStatusChange);
  statusCallbackRef.current = onOrderStatusChange;

  const stopAllStreams = useCallback(() => {
    for (const controller of streamsRef.current.values()) {
      controller.abort();
    }
    streamsRef.current.clear();
  }, []);

  const upsertOrder = useCallback((nextOrder: Order, emitOnChange: boolean) => {
    const prevStatus = lastStatusRef.current.get(nextOrder.id);
    lastStatusRef.current.set(nextOrder.id, nextOrder.status);

    setOrders((prev) => {
      const idx = prev.findIndex((o) => o.id === nextOrder.id);
      if (idx === -1) {
        return [nextOrder, ...prev];
      }
      const copy = [...prev];
      copy[idx] = nextOrder;
      return copy;
    });

    if (emitOnChange && prevStatus !== undefined && prevStatus !== nextOrder.status) {
      statusCallbackRef.current?.({
        orderId: nextOrder.id,
        restaurantName: nextOrder.restaurant.name,
        status: nextOrder.status,
        etaMinutes: nextOrder.etaMinutes,
        totalAmount: nextOrder.totalAmount,
        timestamp: new Date().toISOString(),
      });
    }
  }, []);

  const refreshOrders = useCallback(async () => {
    const reqToken = token;
    if (!reqToken) {
      setOrders([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ count: number; orders: Order[] }>("/api/orders", {
        token: reqToken,
      });
      if (tokenRef.current !== reqToken) return;
      for (const order of res.orders) {
        lastStatusRef.current.set(order.id, order.status);
      }
      setOrders(res.orders);
    } catch (err) {
      if (tokenRef.current !== reqToken) return;
      setError(friendlyErrorMessage(err));
    } finally {
      if (tokenRef.current === reqToken) {
        setLoading(false);
      }
    }
  }, [token]);

  useEffect(() => {
    stopAllStreams();
    lastStatusRef.current.clear();
    setOrders([]);
    setError(null);
    if (!token) {
      return;
    }
    void refreshOrders();
  }, [token, refreshOrders, stopAllStreams]);

  // Open one deduplicated SSE stream per active (non-terminal) order.
  useEffect(() => {
    if (!token) return;

    const activeIds = new Set(
      orders.filter((order) => !TERMINAL_STATUSES.has(order.status)).map((order) => order.id),
    );

    // Abort streams for orders that completed or disappeared
    for (const [id, controller] of streamsRef.current.entries()) {
      if (!activeIds.has(id)) {
        controller.abort();
        streamsRef.current.delete(id);
      }
    }

    // Start streams for newly active orders
    for (const orderId of activeIds) {
      if (streamsRef.current.has(orderId)) {
        continue;
      }

      const controller = new AbortController();
      streamsRef.current.set(orderId, controller);

      void streamSse({
        path: `/api/orders/${encodeURIComponent(orderId)}/stream`,
        method: "GET",
        token,
        signal: controller.signal,
        onEvent: (frame) => {
          if (frame.event === "order_status") {
            try {
              const payload = JSON.parse(frame.data) as { order?: Order };
              if (payload.order) {
                upsertOrder(payload.order, true);
                if (TERMINAL_STATUSES.has(payload.order.status)) {
                  controller.abort();
                  streamsRef.current.delete(orderId);
                }
              }
            } catch {
              // Ignore malformed event chunk
            }
          }
        },
      })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") {
            return;
          }
          // Non-fatal: order remains visible and refreshable
        })
        .finally(() => {
          if (streamsRef.current.get(orderId) === controller) {
            streamsRef.current.delete(orderId);
          }
        });
    }
  }, [orders, token, upsertOrder]);

  useEffect(() => {
    return () => {
      stopAllStreams();
    };
  }, [stopAllStreams]);

  const advanceOrder = useCallback(
    async (orderId: string) => {
      if (!token) return;
      setBusyOrderId(orderId);
      setError(null);
      try {
        const updated = await apiFetch<Order>(`/api/orders/${encodeURIComponent(orderId)}/advance`, {
          method: "POST",
          token,
        });
        upsertOrder(updated, true);
      } catch (err) {
        setError(friendlyErrorMessage(err));
      } finally {
        setBusyOrderId(null);
      }
    },
    [token, upsertOrder],
  );

  const cancelOrder = useCallback(
    async (orderId: string) => {
      if (!token) return;
      setBusyOrderId(orderId);
      setError(null);
      try {
        const updated = await apiFetch<Order>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
          method: "POST",
          token,
        });
        upsertOrder(updated, true);
      } catch (err) {
        setError(friendlyErrorMessage(err));
      } finally {
        setBusyOrderId(null);
      }
    },
    [token, upsertOrder],
  );

  const activeOrderCount = orders.filter((order) => !TERMINAL_STATUSES.has(order.status)).length;

  return {
    orders,
    activeOrderCount,
    loading,
    busyOrderId,
    error,
    clearError: () => setError(null),
    refreshOrders,
    advanceOrder,
    cancelOrder,
  };
}
