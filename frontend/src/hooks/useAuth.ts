import { useCallback, useEffect, useState } from "react";
import {
  apiFetch,
  ApiError,
  friendlyErrorMessage,
  setUnauthorizedHandler,
} from "../services/api";
import type { AuthResponse, Diet, SafeUser } from "../types";

const TOKEN_STORAGE_KEY = "twiggy_genie_jwt";

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Incognito or restricted storage — keep token in memory only.
  }
}

export interface SignupPayload {
  email: string;
  password: string;
  name: string;
  city: string;
  address: string;
  diet: Diet;
  allergens: string[];
  budget: number;
}

export interface UpdateProfilePayload {
  name?: string;
  city?: string;
  address?: string;
  diet?: Diet;
  allergens?: string[];
  budget?: number;
}

export function useAuth() {
  const [token, setToken] = useState<string | null>(() => readStoredToken());
  const [user, setUser] = useState<SafeUser | null>(null);
  const [initializing, setInitializing] = useState<boolean>(() => Boolean(readStoredToken()));
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const logout = useCallback((notice?: string) => {
    writeStoredToken(null);
    setToken(null);
    setUser(null);
    setAuthNotice(notice ?? null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((msg) => {
      logout(msg);
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [logout]);

  useEffect(() => {
    const initialToken = readStoredToken();
    if (!initialToken) {
      setInitializing(false);
      return;
    }

    let cancelled = false;
    apiFetch<{ user: SafeUser }>("/api/profile", {
      token: initialToken,
      skipUnauthorizedRedirect: true,
    })
      .then((res) => {
        if (cancelled) return;
        setToken(initialToken);
        setUser(res.user);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) {
          logout("Your session expired. Please sign in again.");
        } else {
          setAuthNotice(friendlyErrorMessage(error));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setInitializing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [logout]);

  const login = useCallback(async (email: string, password: string): Promise<SafeUser> => {
    const res = await apiFetch<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: { email, password },
      skipUnauthorizedRedirect: true,
    });
    writeStoredToken(res.token);
    setToken(res.token);
    setUser(res.user);
    setAuthNotice(null);
    return res.user;
  }, []);

  const signup = useCallback(async (payload: SignupPayload): Promise<SafeUser> => {
    const res = await apiFetch<AuthResponse>("/api/auth/signup", {
      method: "POST",
      body: payload,
      skipUnauthorizedRedirect: true,
    });
    writeStoredToken(res.token);
    setToken(res.token);
    setUser(res.user);
    setAuthNotice(null);
    return res.user;
  }, []);

  const loginWithGoogle = useCallback(async (idToken: string): Promise<SafeUser> => {
    const res = await apiFetch<AuthResponse & { isNewUser?: boolean }>("/api/auth/google", {
      method: "POST",
      body: { idToken },
      skipUnauthorizedRedirect: true,
    });
    writeStoredToken(res.token);
    setToken(res.token);
    setUser(res.user);
    setAuthNotice(null);
    return res.user;
  }, []);

  const refreshProfile = useCallback(async (): Promise<SafeUser | null> => {
    if (!token) return null;
    const res = await apiFetch<{ user: SafeUser }>("/api/profile", { token });
    setUser(res.user);
    return res.user;
  }, [token]);

  const updateProfile = useCallback(
    async (patch: UpdateProfilePayload): Promise<SafeUser> => {
      if (!token) {
        throw new Error("Not authenticated");
      }
      const res = await apiFetch<{ user: SafeUser }>("/api/profile", {
        method: "PATCH",
        token,
        body: patch,
      });
      setUser(res.user);
      return res.user;
    },
    [token],
  );

  const clearAuthNotice = useCallback(() => setAuthNotice(null), []);

  return {
    token,
    user,
    initializing,
    authNotice,
    clearAuthNotice,
    login,
    signup,
    loginWithGoogle,
    updateProfile,
    refreshProfile,
    logout,
  };
}
