import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, ApiError, friendlyErrorMessage } from "../services/api";
import type { CartState } from "../types";

export interface AddCartResult {
  ok: boolean;
  code?: string;
  message?: string;
}

export function useCart(token: string | null) {
  const [cart, setCart] = useState<CartState | null>(null);
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pulseKey, setPulseKey] = useState(0);
  const tokenRef = useRef<string | null>(token);
  tokenRef.current = token;

  const refreshCart = useCallback(async () => {
    const reqToken = token;
    if (!reqToken) {
      setCart(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const next = await apiFetch<CartState>("/api/cart", { token: reqToken });
      if (tokenRef.current !== reqToken) return;
      setCart(next);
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
    setCart(null);
    setError(null);
    if (!token) {
      return;
    }
    void refreshCart();
  }, [token, refreshCart]);

  const applyCartFromStream = useCallback((next: CartState) => {
    setCart(next);
    setError(null);
    setPulseKey((k) => k + 1);
  }, []);

  const addItem = useCallback(
    async (dishId: string, quantity = 1, replaceCart = false): Promise<AddCartResult> => {
      if (!token) {
        return { ok: false, message: "Please log in first." };
      }
      setMutating(true);
      setError(null);
      try {
        const next = await apiFetch<CartState>("/api/cart/items", {
          method: "POST",
          token,
          body: { dishId, quantity, replaceCart },
        });
        setCart(next);
        setPulseKey((k) => k + 1);
        return { ok: true };
      } catch (err) {
        const code = err instanceof ApiError ? err.code : undefined;
        const message = friendlyErrorMessage(err);
        if (code !== "DIFFERENT_RESTAURANT") {
          setError(message);
        }
        return { ok: false, code, message };
      } finally {
        setMutating(false);
      }
    },
    [token],
  );

  const updateQuantity = useCallback(
    async (dishId: string, quantity: number) => {
      if (!token) return;
      setMutating(true);
      setError(null);
      try {
        const next = await apiFetch<CartState>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
          method: "PATCH",
          token,
          body: { quantity },
        });
        setCart(next);
        setPulseKey((k) => k + 1);
      } catch (err) {
        setError(friendlyErrorMessage(err));
      } finally {
        setMutating(false);
      }
    },
    [token],
  );

  const removeItem = useCallback(
    async (dishId: string) => {
      if (!token) return;
      setMutating(true);
      setError(null);
      try {
        const next = await apiFetch<CartState>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
          method: "DELETE",
          token,
        });
        setCart(next);
        setPulseKey((k) => k + 1);
      } catch (err) {
        setError(friendlyErrorMessage(err));
      } finally {
        setMutating(false);
      }
    },
    [token],
  );

  const clearCart = useCallback(async () => {
    if (!token) return;
    setMutating(true);
    setError(null);
    try {
      const next = await apiFetch<CartState>("/api/cart", {
        method: "DELETE",
        token,
      });
      setCart(next);
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setMutating(false);
    }
  }, [token]);

  const itemCount = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  return {
    cart,
    itemCount,
    loading,
    mutating,
    error,
    pulseKey,
    clearError: () => setError(null),
    refreshCart,
    applyCartFromStream,
    addItem,
    updateQuantity,
    removeItem,
    clearCart,
  };
}
