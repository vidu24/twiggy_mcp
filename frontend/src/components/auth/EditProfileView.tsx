import { AlertCircle, ArrowLeft, Check, Loader2, Plus, X } from "lucide-react";
import { useState } from "react";
import type { UpdateProfilePayload } from "../../hooks/useAuth";
import { friendlyErrorMessage } from "../../services/api";
import { COMMON_ALLERGENS, type Diet, type SafeUser } from "../../types";
import { getInitials } from "../../utils/foodImages";

interface EditProfileViewProps {
  user: SafeUser;
  onCancel: () => void;
  onSave: (patch: UpdateProfilePayload) => Promise<void>;
}

const BUDGET_PRESETS = [
  { label: "Under ₹200", value: 200 },
  { label: "₹200–₹500", value: 450 },
  { label: "₹500–₹800", value: 750 },
  { label: "₹1,000+", value: 1200 },
] as const;

const DIET_LABELS: Record<Diet, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-Veg",
};

export function EditProfileView({ user, onCancel, onSave }: EditProfileViewProps) {
  const [name, setName] = useState(user.name);
  const [diet, setDiet] = useState<Diet>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [customAllergen, setCustomAllergen] = useState("");
  const [budget, setBudget] = useState(String(user.budget));
  const [saving, setSaving] = useState(false);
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
    if (!name.trim()) {
      setError("Name cannot be empty.");
      return;
    }
    const parsedBudget = Number(budget);
    if (!Number.isInteger(parsedBudget) || parsedBudget <= 0) {
      setError("Budget must be a positive whole number in ₹.");
      return;
    }
    setSaving(true);
    try {
      // Strictly permanent preference fields only — city/address live in the top-bar Location switcher.
      await onSave({
        name: name.trim(),
        diet,
        allergens,
        budget: parsedBudget,
      });
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const numericBudget = Number(budget) || 0;

  return (
    <div className="scroll-pane-light h-full overflow-y-auto bg-[#FFF4E6] text-[#1F1218]">
      <div className="animate-fade-up mx-auto max-w-2xl px-5 py-8 pb-24 sm:px-8 md:py-10 md:pb-12">
        <button
          type="button"
          onClick={onCancel}
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#3A2630]/80 transition hover:text-[#FF5A1F]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <h1 className="font-display text-4xl text-[#1F1218] sm:text-5xl">Edit profile</h1>
        <p className="mt-1.5 text-sm text-[#3A2630]/70">
          Genie uses these permanent preferences to filter every recommendation and cart check.
        </p>

        <div className="mt-6 flex items-center gap-4">
          <div className="font-display flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#FF5A1F] text-2xl text-[#FFF4E6] shadow-lg shadow-[#FF5A1F]/25">
            {getInitials(name || user.name)}
          </div>
          <div>
            <div className="text-sm font-bold text-[#1F1218]">{user.email}</div>
            <div className="text-xs text-[#3A2630]/60">
              Location ({user.city}) is updated anytime from the top bar.
            </div>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-7 space-y-6">
          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="edit-name"
              className="mb-1.5 block text-xs font-bold text-[#3A2630]/85"
            >
              Name
            </label>
            <input
              id="edit-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-2xl border border-[#E6D4BC] bg-white px-4 py-3 text-sm font-medium text-[#1F1218] shadow-xs transition focus:border-[#FF5A1F] focus:outline-none focus:ring-2 focus:ring-[#FF5A1F]/20"
            />
          </div>

          <div>
            <label className="mb-2 block text-xs font-bold text-[#3A2630]/85">
              Budget per meal
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {BUDGET_PRESETS.map((preset) => {
                const active = numericBudget === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setBudget(String(preset.value))}
                    className={`rounded-full px-3 py-2.5 text-xs font-bold transition ${
                      active
                        ? "bg-[#FF5A1F] text-[#FFF4E6] shadow-md shadow-[#FF5A1F]/25"
                        : "bg-white text-[#1F1218] ring-1 ring-[#E6D4BC] hover:ring-[#FF5A1F]/60"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex items-center gap-3">
              <span className="text-xs font-semibold text-[#3A2630]/65">Exact limit (₹):</span>
              <input
                type="number"
                min={1}
                max={1000000}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                aria-label="Custom budget in rupees"
                className="w-32 rounded-full border border-[#E6D4BC] bg-white px-4 py-1.5 text-sm font-bold text-[#1F1218] focus:border-[#FF5A1F] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-bold text-[#3A2630]/85">
              Dietary preference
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
                    className={`rounded-full px-3 py-2.5 text-xs font-bold transition ${
                      active
                        ? "bg-[#FF5A1F] text-[#FFF4E6] shadow-md shadow-[#FF5A1F]/25"
                        : "bg-white text-[#1F1218] ring-1 ring-[#E6D4BC] hover:ring-[#FF5A1F]/60"
                    }`}
                  >
                    {DIET_LABELS[option]}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-bold text-[#3A2630]/85">
              Allergens to block
            </label>
            <div className="flex flex-wrap gap-2">
              {COMMON_ALLERGENS.map((item) => {
                const active = allergens.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleAllergen(item)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold capitalize transition ${
                      active
                        ? "bg-[#1F1218] text-[#FFF4E6] shadow-sm"
                        : "bg-white text-[#1F1218] ring-1 ring-[#E6D4BC] hover:ring-[#1F1218]/40"
                    }`}
                  >
                    {active && <Check className="h-3 w-3 text-[#7BE0A0]" />}
                    {item.replace("_", " ")}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex gap-2">
              <input
                value={customAllergen}
                onChange={(e) => setCustomAllergen(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomAllergen();
                  }
                }}
                placeholder="Add custom allergen (e.g. mustard)..."
                className="flex-1 rounded-full border border-[#E6D4BC] bg-white px-4 py-2 text-xs text-[#1F1218] focus:border-[#FF5A1F] focus:outline-none"
              />
              <button
                type="button"
                onClick={addCustomAllergen}
                className="inline-flex items-center gap-1 rounded-full bg-[#3A2630] px-4 py-2 text-xs font-bold text-[#FFF4E6] transition hover:bg-[#1F1218]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>

            {allergens.filter((a) => !(COMMON_ALLERGENS as readonly string[]).includes(a)).length >
              0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {allergens
                  .filter((a) => !(COMMON_ALLERGENS as readonly string[]).includes(a))
                  .map((a) => (
                    <span
                      key={a}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#1F1218] px-3 py-1 text-xs font-semibold text-[#FFF4E6]"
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

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#FF5A1F] px-6 py-3.5 text-sm font-bold text-[#FFF4E6] shadow-lg shadow-[#FF5A1F]/25 transition hover:bg-[#e04810] active:scale-[0.99] disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save preferences
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="mt-3 w-full py-2 text-center text-xs font-semibold text-[#3A2630]/75 transition hover:text-[#1F1218]"
            >
              Discard changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
