import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MapPin,
  PencilLine,
  Plus,
  X,
} from "lucide-react";
import { useState } from "react";
import type { UpdateProfilePayload } from "../../hooks/useAuth";
import { friendlyErrorMessage } from "../../services/api";
import { COMMON_ALLERGENS, type Diet, type SafeUser } from "../../types";

interface ProfileModalProps {
  user: SafeUser;
  onClose: () => void;
  onSave: (patch: UpdateProfilePayload) => Promise<void>;
}

const DIET_BADGE: Record<Diet, string> = {
  veg: "border-emerald-200 bg-emerald-50 text-emerald-800",
  jain: "border-teal-200 bg-teal-50 text-teal-800",
  eggetarian: "border-amber-200 bg-amber-50 text-amber-800",
  nonveg: "border-rose-200 bg-rose-50 text-rose-800",
};

export function ProfileModal({ user, onClose, onSave }: ProfileModalProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(user.name);
  const [diet, setDiet] = useState<Diet>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [customAllergen, setCustomAllergen] = useState("");
  const [budget, setBudget] = useState(String(user.budget));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const resetDraft = () => {
    setName(user.name);
    setDiet(user.diet);
    setAllergens(user.allergens);
    setCustomAllergen("");
    setBudget(String(user.budget));
    setError(null);
  };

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
    setSavedNotice(false);
    const parsedBudget = Number(budget);
    if (!Number.isInteger(parsedBudget) || parsedBudget <= 0) {
      setError("Budget must be a positive whole number in ₹.");
      return;
    }
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        diet,
        allergens,
        budget: parsedBudget,
      });
      setIsEditing(false);
      setSavedNotice(true);
    } catch (err) {
      setError(friendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/45 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-stone-900">
              {isEditing ? "Edit Profile" : "Your Profile"}
            </h2>
            <p className="text-xs text-stone-500">
              {isEditing
                ? "Permanent preferences apply immediately across MCP, cart, and memory."
                : "Dietary guardrails and account details."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            aria-label="Close profile modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!isEditing ? (
          <div className="space-y-4 p-5">
            {savedNotice && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Profile updated</span>
              </div>
            )}

            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
              <div className="text-sm font-bold text-stone-900">{user.name}</div>
              <div className="mt-0.5 text-xs text-stone-500">{user.email}</div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-stone-200 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                  Diet
                </div>
                <span
                  className={`mt-1.5 inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${DIET_BADGE[user.diet]}`}
                >
                  {user.diet}
                </span>
              </div>
              <div className="rounded-xl border border-stone-200 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                  Default Budget
                </div>
                <div className="mt-1 text-sm font-bold text-stone-900">₹{user.budget}</div>
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                Allergens
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {user.allergens.length > 0 ? (
                  user.allergens.map((item) => (
                    <span
                      key={item}
                      className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium capitalize text-rose-800"
                    >
                      {item.replace("_", " ")}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-stone-500">None</span>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                <MapPin className="h-3 w-3 text-orange-600" />
                <span>Current Location (read-only)</span>
              </div>
              <div className="mt-1 text-xs font-semibold text-stone-900">{user.city}</div>
              <div className="mt-0.5 text-xs text-stone-600">{user.address}</div>
              <p className="mt-1.5 text-[11px] text-stone-400">
                Change location anytime from the city selector in the top bar.
              </p>
            </div>

            <div className="flex justify-end gap-2 border-t border-stone-100 pt-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  resetDraft();
                  setSavedNotice(false);
                  setIsEditing(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
              >
                <PencilLine className="h-3.5 w-3.5" />
                Edit my profile
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-semibold text-stone-700">Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-700">
                  Budget (₹)
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  max={1000000}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none"
                />
              </div>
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
              <label className="mb-1 block text-xs font-semibold text-stone-700">Allergens</label>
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
                  placeholder="Add custom allergen..."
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

              {allergens.filter((a) => !(COMMON_ALLERGENS as readonly string[]).includes(a))
                .length > 0 && (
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

            <div className="flex justify-end gap-2 border-t border-stone-100 pt-3">
              <button
                type="button"
                onClick={() => {
                  resetDraft();
                  setIsEditing(false);
                }}
                className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Changes
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
