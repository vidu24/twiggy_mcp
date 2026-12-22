import {
  AlertCircle,
  ChefHat,
  Loader2,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { useState } from "react";
import { friendlyErrorMessage } from "../../services/api";
import {
  COMMON_ALLERGENS,
  type Diet,
  INDIAN_CITIES,
} from "../../types";
import type { SignupPayload } from "../../hooks/useAuth";

interface AuthScreenProps {
  notice: string | null;
  onDismissNotice: () => void;
  onLogin: (email: string, password: string) => Promise<unknown>;
  onSignup: (payload: SignupPayload) => Promise<unknown>;
}

const DEMO_ACCOUNTS = [
  {
    label: "Veg + Peanut Allergy",
    meta: "Bengaluru · Budget ₹400",
    email: "veg.demo@twiggy.local",
    password: "TwiggyDemo123!",
    badge: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  {
    label: "Non-Veg Explorer",
    meta: "Mumbai · Budget ₹800",
    email: "nonveg.demo@twiggy.local",
    password: "TwiggyDemo123!",
    badge: "bg-orange-50 text-orange-800 border-orange-200",
  },
] as const;

export function AuthScreen({
  notice,
  onDismissNotice,
  onLogin,
  onSignup,
}: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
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

  return (
    <div className="flex min-h-full items-center justify-center bg-[#FAFAF9] px-4 py-10">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-xl shadow-stone-200/50 md:grid-cols-5">
        {/* Left warm intro panel */}
        <div className="flex flex-col justify-between bg-gradient-to-br from-orange-600 via-orange-600 to-amber-600 p-7 text-white md:col-span-2">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-xs">
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Ordering over MCP</span>
            </div>
            <div className="mt-5 flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-orange-600 shadow-sm">
                <ChefHat className="h-6 w-6" />
              </div>
              <span className="text-2xl font-extrabold tracking-tight">Twiggy Genie</span>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-orange-50">
              Tell Genie what you're craving in English or Hinglish. Every search, cart edit,
              diet/allergen check, and order confirmation flows through the live{" "}
              <code className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-xs">/mcp</code>{" "}
              server with full tool traces.
            </p>
          </div>

          <div className="mt-8 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-orange-100">
              Try Demo Accounts
            </div>
            {DEMO_ACCOUNTS.map((demo) => (
              <button
                key={demo.email}
                type="button"
                disabled={submitting}
                onClick={() => void handleDemoLogin(demo.email, demo.password)}
                className="w-full rounded-2xl border border-white/25 bg-white/10 p-3 text-left transition hover:bg-white/20 disabled:opacity-60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">{demo.label}</span>
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold">
                    One-click
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-orange-100">{demo.meta}</div>
                <div className="mt-1 font-mono text-[10px] text-orange-50/90">
                  {demo.email} / {demo.password}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right form panel */}
        <div className="p-6 sm:p-8 md:col-span-3">
          <div className="mb-5 flex rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`flex-1 rounded-lg py-2 text-xs font-semibold transition ${
                mode === "login"
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              Log in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
              }}
              className={`flex-1 rounded-lg py-2 text-xs font-semibold transition ${
                mode === "signup"
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-500 hover:text-stone-800"
              }`}
            >
              Sign up
            </button>
          </div>

          {notice && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              <span className="flex-1">{notice}</span>
              <button
                type="button"
                onClick={onDismissNotice}
                className="rounded p-0.5 hover:bg-amber-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            {mode === "signup" && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">Full Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-700">Password</label>
              <input
                required
                type="password"
                minLength={mode === "signup" ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "signup" ? "Min 8 characters" : "Enter password"}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
              />
            </div>

            {mode === "signup" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-stone-700">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
                    >
                      {INDIAN_CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-stone-700">
                      Default Budget (₹)
                    </label>
                    <input
                      required
                      type="number"
                      min={1}
                      max={1000000}
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-700">
                    Delivery Address
                  </label>
                  <input
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="12 MG Road, Indiranagar"
                    className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-700">Diet</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(["veg", "jain", "eggetarian", "nonveg"] as Diet[]).map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setDiet(option)}
                        className={`rounded-lg border py-1.5 text-xs font-semibold capitalize transition ${
                          diet === option
                            ? "border-orange-500 bg-orange-50 text-orange-800"
                            : "border-stone-200 text-stone-600 hover:bg-stone-50"
                        }`}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-700">
                    Allergens (optional)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {COMMON_ALLERGENS.map((item) => {
                      const active = allergens.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleAllergen(item)}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                            active
                              ? "border-rose-300 bg-rose-50 text-rose-800"
                              : "border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
                          }`}
                        >
                          {item.replace("_", " ")}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-2 flex gap-1.5">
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
                      className="flex-1 rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs focus:border-orange-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={addCustomAllergen}
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                  {allergens.filter(
                    (a) => !(COMMON_ALLERGENS as readonly string[]).includes(a),
                  ).length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {allergens
                        .filter((a) => !(COMMON_ALLERGENS as readonly string[]).includes(a))
                        .map((a) => (
                          <span
                            key={a}
                            className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-800"
                          >
                            {a}
                            <button type="button" onClick={() => toggleAllergen(a)}>
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === "login" ? "Log in to Genie" : "Create account"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
