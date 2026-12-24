import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { SignupPayload } from "../../hooks/useAuth";
import { friendlyErrorMessage } from "../../services/api";
import { COMMON_ALLERGENS, type Diet, INDIAN_CITIES } from "../../types";
import { HERO_DOSA_URL } from "../../utils/foodImages";
import { GenieEmblem } from "../layout/GenieEmblem";

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: Record<string, unknown>,
          ) => void;
        };
      };
    };
  }
}

interface AuthScreenProps {
  notice: string | null;
  onDismissNotice: () => void;
  onLogin: (email: string, password: string) => Promise<unknown>;
  onSignup: (payload: SignupPayload) => Promise<unknown>;
  onGoogleLogin: (idToken: string) => Promise<unknown>;
}

const DEMO_ACCOUNTS = [
  {
    label: "Veg + Peanut Allergy",
    meta: "Bengaluru · Budget ₹400",
    email: "veg.demo@twiggy.local",
    password: "TwiggyDemo123!",
  },
  {
    label: "Non-Veg Explorer",
    meta: "Mumbai · Budget ₹800",
    email: "nonveg.demo@twiggy.local",
    password: "TwiggyDemo123!",
  },
] as const;

const DIET_LABELS: Record<Diet, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-Veg",
};

export function AuthScreen({
  notice,
  onDismissNotice,
  onLogin,
  onSignup,
  onGoogleLogin,
}: AuthScreenProps) {
  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "").trim();
  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const onGoogleLoginRef = useRef(onGoogleLogin);
  onGoogleLoginRef.current = onGoogleLogin;

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [signupStep, setSignupStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState<string>("Bengaluru");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState<Diet>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [customAllergen, setCustomAllergen] = useState("");
  const [budget, setBudget] = useState("500");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== "login" || !googleClientId || !googleBtnRef.current) {
      return;
    }

    let cancelled = false;
    const renderGoogleButton = () => {
      if (cancelled || !googleBtnRef.current || !window.google?.accounts?.id) {
        return;
      }
      googleBtnRef.current.replaceChildren();
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response) => {
          if (!response.credential) {
            setError("Google sign-in did not return a token.");
            return;
          }
          setError(null);
          setSubmitting(true);
          void onGoogleLoginRef
            .current(response.credential)
            .catch((err: unknown) => {
              setError(friendlyErrorMessage(err));
            })
            .finally(() => {
              setSubmitting(false);
            });
        },
      });
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: "outline",
        size: "large",
        text: "continue_with",
        shape: "pill",
        width: 320,
      });
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (window.google?.accounts?.id) {
      renderGoogleButton();
      return () => {
        cancelled = true;
      };
    }

    const script = existingScript ?? document.createElement("script");
    if (!existingScript) {
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", renderGoogleButton);
    return () => {
      cancelled = true;
      script.removeEventListener("load", renderGoogleButton);
    };
  }, [googleClientId, mode]);

  const toggleAllergen = (item: string) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  };

  const addCustomAllergen = () => {
    const cleaned = customAllergen.trim().toLowerCase();
    if (!cleaned) return;
    if (!allergens.includes(cleaned)) {
      setAllergens((prev) => [...prev, cleaned]);
    }
    setCustomAllergen("");
  };

  const handleNextSignupStep = () => {
    setError(null);
    if (!name.trim()) {
      setError("Please enter your name.");
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (!address.trim()) {
      setError("Please enter a delivery address.");
      return;
    }
    setSignupStep(2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === "signup" && signupStep === 1) {
      handleNextSignupStep();
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        await onLogin(email, password);
      } else {
        const parsedBudget = Number(budget);
        if (!Number.isInteger(parsedBudget) || parsedBudget <= 0) {
          throw new Error("Budget must be a positive whole number in ₹.");
        }
        await onSignup({
          email,
          password,
          name,
          city,
          address,
          diet,
          allergens,
          budget: parsedBudget,
        });
      }
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (demoEmail: string, demoPassword: string) => {
    setMode("login");
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
    setSubmitting(true);
    try {
      await onLogin(demoEmail, demoPassword);
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const budgetValue = Math.min(2500, Math.max(100, Number(budget) || 500));

  return (
    <div className="min-h-full bg-[#1F1218] text-[#FFF4E6] lg:grid lg:grid-cols-12">
      {/* Immersive Food Hero Panel */}
      <div className="relative flex min-h-[260px] flex-col justify-between overflow-hidden lg:col-span-6 lg:min-h-full xl:col-span-7">
        <img
          src={HERO_DOSA_URL}
          alt="Golden masala dosa with idli, sambar, and coconut chutney on a banana leaf"
          className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-700 hover:scale-[1.03]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#1F1218] via-[#1F1218]/45 to-[#1F1218]/55 lg:bg-gradient-to-r lg:from-[#1F1218]/35 lg:via-[#1F1218]/25 lg:to-[#1F1218]" />

        <div className="relative z-10 flex items-center gap-2.5 p-6 sm:p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#281820]/90 ring-2 ring-[#FFB23F]/60 shadow-lg backdrop-blur-sm">
            <GenieEmblem className="h-7 w-7" />
          </div>
          <span className="font-display text-2xl tracking-tight text-[#FFF4E6] drop-shadow">
            Twiggy Genie
          </span>
        </div>

        <div className="relative z-10 p-6 sm:p-10 lg:pb-12">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#1F1218]/75 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#FFB23F] ring-1 ring-[#FFB23F]/35 backdrop-blur-sm">
            <Sparkles className="h-3 w-3" />
            <span>AI Food Ordering · Live MCP</span>
          </div>
          <h2 className="font-display mt-3 max-w-lg text-3xl leading-[1.08] text-[#FFF4E6] sm:text-4xl lg:text-5xl">
            Eat what you&apos;re truly craving.
          </h2>
          <p className="mt-3 hidden max-w-md text-sm leading-relaxed text-[#FFF4E6]/80 sm:block">
            An AI food companion that knows your taste, budget and allergies, and finds the right
            plate in seconds — backed by real diet, allergen, and order guardrails.
          </p>

          <div className="mt-5 hidden flex-wrap gap-2 lg:flex">
            {["6 Indian cities", "3,000+ dishes", "Allergen-safe MCP", "Live order SSE"].map(
              (chip) => (
                <span
                  key={chip}
                  className="rounded-full bg-[#281820]/80 px-3 py-1 text-xs font-medium text-[#FFF4E6]/90 ring-1 ring-white/15 backdrop-blur-sm"
                >
                  {chip}
                </span>
              ),
            )}
          </div>
        </div>
      </div>

      {/* Authentication Surface */}
      <div className="flex flex-col justify-center px-5 py-8 sm:px-10 lg:col-span-6 lg:px-12 xl:col-span-5 xl:px-16">
        <div className="animate-fade-up mx-auto w-full max-w-md">
          {/* Mode Tabs */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mb-6 flex rounded-full border border-[#3A2630] bg-[#281820] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`flex-1 rounded-full py-2 text-xs font-bold transition ${
                mode === "login"
                  ? "bg-[#FF5A1F] text-[#1F1218] shadow-sm shadow-[#FF5A1F]/25"
                  : "text-[#FFF4E6]/65 hover:text-[#FFF4E6]"
              }`}
            >
              Log in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signup"}
              onClick={() => {
                setMode("signup");
                setSignupStep(1);
                setError(null);
              }}
              className={`flex-1 rounded-full py-2 text-xs font-bold transition ${
                mode === "signup"
                  ? "bg-[#FF5A1F] text-[#1F1218] shadow-sm shadow-[#FF5A1F]/25"
                  : "text-[#FFF4E6]/65 hover:text-[#FFF4E6]"
              }`}
            >
              Create account
            </button>
          </div>

          {mode === "signup" && (
            <div className="mb-5">
              <div className="grid grid-cols-2 gap-2">
                <div className="h-1.5 rounded-full bg-[#FFB23F]" />
                <div
                  className={`h-1.5 rounded-full transition-colors duration-300 ${
                    signupStep === 2 ? "bg-[#FFB23F]" : "bg-[#3A2630]"
                  }`}
                />
              </div>
              <div className="mt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#FFB23F]">
                Step {signupStep} of 2
              </div>
            </div>
          )}

          {mode === "login" ? (
            <div className="mb-6">
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#FFB23F]">
                Welcome back
              </div>
              <h1 className="font-display mt-1.5 text-3xl leading-[1.1] text-[#FFF4E6] sm:text-4xl">
                Hungry? Genie&apos;s ready when you are.
              </h1>
            </div>
          ) : (
            <div className="mb-5">
              <h1 className="font-display text-3xl leading-[1.1] text-[#FFF4E6] sm:text-4xl">
                {signupStep === 1 ? "Set up your table." : "Tell Genie what you love."}
              </h1>
              <p className="mt-1.5 text-sm text-[#FFF4E6]/65">
                {signupStep === 1
                  ? "Your account details and delivery location."
                  : "Your taste, budget and allergies shape every pick."}
              </p>
            </div>
          )}

          {notice && (
            <div className="mb-4 flex items-center gap-2 rounded-2xl border border-[#FFB23F]/40 bg-[#FFB23F]/10 px-3.5 py-2.5 text-xs text-[#FFD99A]">
              <AlertCircle className="h-4 w-4 shrink-0 text-[#FFB23F]" />
              <span className="flex-1">{notice}</span>
              <button
                type="button"
                onClick={onDismissNotice}
                className="rounded-full p-0.5 hover:bg-white/10"
                aria-label="Dismiss notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-center gap-2 rounded-2xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-300" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {mode === "login" && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#FFF4E6]/75">
                    Email
                  </label>
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-2xl border border-[#4A313E] bg-[#3A2630]/80 px-4 py-3 text-sm text-[#FFF4E6] placeholder:text-[#FFF4E6]/35 transition focus:border-[#FF5A1F] focus:bg-[#3A2630] focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]/25"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#FFF4E6]/75">
                    Password
                  </label>
                  <input
                    required
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-2xl border border-[#4A313E] bg-[#3A2630]/80 px-4 py-3 text-sm text-[#FFF4E6] placeholder:text-[#FFF4E6]/35 transition focus:border-[#FF5A1F] focus:bg-[#3A2630] focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]/25"
                  />
                </div>
              </>
            )}

            {mode === "signup" && signupStep === 1 && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#FFF4E6]/75">
                    Your name
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="w-full rounded-2xl border border-[#4A313E] bg-[#3A2630]/80 px-4 py-2.5 text-sm text-[#FFF4E6] placeholder:text-[#FFF4E6]/35 focus:border-[#FF5A1F] focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]/25"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#FFF4E6]/75">
                      Email
                    </label>
                    <input
                      required
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-2xl border border-[#4A313E] bg-[#3A2630]/80 px-4 py-2.5 text-sm text-[#FFF4E6] placeholder:text-[#FFF4E6]/35 focus:border-[#FF5A1F] focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]/25"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-[#FFF4E6]/75">
                      Password
                    </label>
                    <input
                      required
                      type="password"
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 8 chars"
                      className="w-full rounded-2xl border border-[#4A313E] bg-[#3A2630]/80 px-4 py-2.5 text-sm text-[#FFF4E6] placeholder:text-[#FFF4E6]/35 focus:border-[#FF5A1F] focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]/25"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#FFF4E6]/75">
                    City
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {INDIAN_CITIES.map((c) => {
                      const active = city === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCity(c)}
                          className={`rounded-full border px-2 py-1.5 text-xs font-semibold transition ${
                            active
                              ? "border-[#FF5A1F] bg-[#FF5A1F] text-[#1F1218]"
                              : "border-[#4A313E] bg-[#281820] text-[#FFF4E6]/80 hover:border-[#FFB23F]/50"
                          }`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#FFF4E6]/75">
                    Delivery address
                  </label>
                  <input
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="12 MG Road, Indiranagar"
                    className="w-full rounded-2xl border border-[#4A313E] bg-[#3A2630]/80 px-4 py-2.5 text-sm text-[#FFF4E6] placeholder:text-[#FFF4E6]/35 focus:border-[#FF5A1F] focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]/25"
                  />
                </div>
              </>
            )}

            {mode === "signup" && signupStep === 2 && (
              <>
                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-[0.14em] text-[#FFB23F]">
                    Diet
                  </label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(["veg", "jain", "eggetarian", "nonveg"] as Diet[]).map((option) => {
                      const active = diet === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setDiet(option)}
                          className={`rounded-full border px-3 py-2 text-xs font-bold transition ${
                            active
                              ? "border-[#FF5A1F] bg-[#FF5A1F] text-[#1F1218] shadow-sm shadow-[#FF5A1F]/25"
                              : "border-[#4A313E] bg-[#3A2630]/80 text-[#FFF4E6]/85 hover:border-[#FFB23F]/50"
                          }`}
                        >
                          {DIET_LABELS[option]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-end justify-between">
                    <label className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#FFB23F]">
                      Budget per meal
                    </label>
                    <span className="font-display text-3xl text-[#FFB23F]">
                      ₹{budgetValue}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={2500}
                    step={50}
                    value={budgetValue}
                    onChange={(e) => setBudget(e.target.value)}
                    aria-label="Budget per meal in rupees"
                    className="genie-slider mt-3 w-full"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-[#FFF4E6]/45">
                    <span>₹100</span>
                    <span>₹2,500</span>
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-[0.14em] text-[#FFB23F]">
                    Allergens to block (optional)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {COMMON_ALLERGENS.map((item) => {
                      const active = allergens.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleAllergen(item)}
                          className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold capitalize transition ${
                            active
                              ? "border-[#FF5A1F] bg-[#FF5A1F] text-[#1F1218]"
                              : "border-[#4A313E] bg-[#3A2630]/80 text-[#FFF4E6]/80 hover:border-[#FFB23F]/40"
                          }`}
                        >
                          {active && <Check className="h-3 w-3" />}
                          {item.replace("_", " ")}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-2.5 flex gap-2">
                    <input
                      value={customAllergen}
                      onChange={(e) => setCustomAllergen(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCustomAllergen();
                        }
                      }}
                      placeholder="Add other allergen..."
                      className="flex-1 rounded-full border border-[#4A313E] bg-[#3A2630]/70 px-3.5 py-2 text-xs text-[#FFF4E6] placeholder:text-[#FFF4E6]/35 focus:border-[#FF5A1F] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={addCustomAllergen}
                      className="inline-flex items-center gap-1 rounded-full border border-[#4A313E] bg-[#281820] px-3 py-2 text-xs font-semibold text-[#FFB23F] hover:bg-[#3A2630]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                  {allergens.filter(
                    (a) => !(COMMON_ALLERGENS as readonly string[]).includes(a),
                  ).length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {allergens
                        .filter((a) => !(COMMON_ALLERGENS as readonly string[]).includes(a))
                        .map((a) => (
                          <span
                            key={a}
                            className="inline-flex items-center gap-1 rounded-full bg-[#FF5A1F]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#FFB23F] ring-1 ring-[#FF5A1F]/40"
                          >
                            {a}
                            <button
                              type="button"
                              onClick={() => toggleAllergen(a)}
                              aria-label={`Remove ${a}`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="flex gap-2 pt-1">
              {mode === "signup" && signupStep === 2 && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSignupStep(1);
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-full border border-[#4A313E] bg-[#281820] px-4 py-3 text-sm font-semibold text-[#FFF4E6] transition hover:bg-[#3A2630]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[#FF5A1F] px-5 py-3 text-sm font-bold text-[#1F1218] shadow-lg shadow-[#FF5A1F]/25 transition hover:bg-[#ff6d38] active:scale-[0.99] disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === "login"
                  ? "Log in to Genie"
                  : signupStep === 1
                    ? "Continue"
                    : "Create account"}
                {mode === "signup" && signupStep === 1 && <ArrowRight className="h-4 w-4" />}
              </button>
            </div>
          </form>

          {mode === "login" && googleClientId && (
            <div className="mt-5">
              <div className="relative my-3 flex items-center">
                <div className="flex-1 border-t border-[#3A2630]" />
                <span className="px-3 text-xs text-[#FFF4E6]/45">or</span>
                <div className="flex-1 border-t border-[#3A2630]" />
              </div>
              <div className="flex justify-center">
                <div ref={googleBtnRef} className="overflow-hidden rounded-full" />
              </div>
            </div>
          )}

          {mode === "login" && (
            <div className="mt-7 border-t border-[#3A2630] pt-5">
              <div className="mb-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#FFB23F]/80">
                Try Demo Accounts
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {DEMO_ACCOUNTS.map((demo) => (
                  <button
                    key={demo.email}
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleDemoLogin(demo.email, demo.password)}
                    className="group rounded-2xl border border-[#4A313E] bg-[#281820] p-3 text-left transition hover:border-[#FFB23F]/60 hover:bg-[#3A2630] disabled:opacity-60"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-[#FFF4E6]">{demo.label}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#FFB23F]/90">{demo.meta}</div>
                    <div className="mt-1 truncate font-mono text-[10px] text-[#FFF4E6]/45 group-hover:text-[#FFF4E6]/65">
                      {demo.email}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="mt-6 text-center text-xs text-[#FFF4E6]/50">
            {mode === "login" ? (
              <>
                New to Twiggy Genie?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setSignupStep(1);
                    setError(null);
                  }}
                  className="font-semibold text-[#FFB23F] hover:underline"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                  }}
                  className="font-semibold text-[#FFB23F] hover:underline"
                >
                  Log in
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
