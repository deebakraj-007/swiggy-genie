import React, { useEffect, useState } from "react";
import { CheckCircle2, Loader2, MapPin, Plus, Save, ShieldCheck, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { DietType } from "../types";

const ALLERGEN_OPTIONS = [
  "peanuts",
  "tree_nuts",
  "dairy",
  "gluten",
  "soy",
  "shellfish",
  "fish",
  "eggs",
  "sesame",
  "mustard",
];

export const ProfilePage: React.FC = () => {
  const { user, setUserDirectly } = useAuth();

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [budget, setBudget] = useState("500");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);

  const [addrLabel, setAddrLabel] = useState("Home");
  const [addrLine1, setAddrLine1] = useState("");
  const [addrArea, setAddrArea] = useState("");
  const [addrCity, setAddrCity] = useState("");
  const [addrPin, setAddrPin] = useState("");

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || "");
      setPhone(user.phone || "");
      setCity(user.profile.city || "");
      setAddrCity(user.profile.city || "");
      setBudget(String(user.profile.default_budget || 500));
      setDiet(user.profile.diet);
      setAllergens(user.profile.allergens || []);
    }
  }, [user]);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const updated = await api.updateProfile({
        full_name: fullName,
        phone,
        city,
        default_budget: Number(budget) || 500,
        diet,
        allergens,
      });
      setUserDirectly(updated);
      setNotice({ type: "ok", text: "Profile & safety preferences saved." });
    } catch (err) {
      setNotice({ type: "err", text: err instanceof Error ? err.message : "Save failed." });
    } finally {
      setSaving(false);
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addrLine1.trim()) return;
    try {
      const updated = await api.addAddress({
        label: addrLabel || "Home",
        line1: addrLine1,
        area: addrArea,
        city: addrCity || city,
        pincode: addrPin,
        is_default: (user?.profile.addresses.length || 0) === 0,
      });
      setUserDirectly(updated);
      setAddrLine1("");
      setAddrArea("");
      setAddrPin("");
      setNotice({ type: "ok", text: "Delivery address added." });
    } catch (err) {
      setNotice({ type: "err", text: err instanceof Error ? err.message : "Failed to add address." });
    }
  };

  const handleDeleteAddress = async (id: string) => {
    try {
      const updated = await api.deleteAddress(id);
      setUserDirectly(updated);
    } catch {
      setNotice({ type: "err", text: "Could not delete address." });
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="font-display text-3xl font-bold text-white">Profile & Guardrails</h1>
        <p className="mt-1 text-sm text-slate-400">
          Your dietary preference and allergen exclusions are strictly enforced on the backend for both web and MCP orders.
        </p>
      </div>

      {notice && (
        <div
          className={`mb-5 flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium ${
            notice.type === "ok"
              ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
              : "bg-red-500/15 text-red-300 ring-1 ring-red-500/30"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {notice.text}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <form onSubmit={handleSave} className="glass-panel rounded-3xl p-6 space-y-5 lg:col-span-7">
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold uppercase tracking-wider">
            <ShieldCheck className="h-4 w-4" /> Safety Preferences
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-obsidian-950 px-3.5 py-2.5 text-sm text-white focus:border-brand-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full rounded-xl border border-white/10 bg-obsidian-950 px-3.5 py-2.5 text-sm text-white focus:border-brand-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">Default City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-obsidian-950 px-3.5 py-2.5 text-sm text-white focus:border-brand-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">Default Budget (₹)</label>
              <input
                type="number"
                min={50}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-obsidian-950 px-3.5 py-2.5 text-sm text-white focus:border-brand-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-300">Diet Mode</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(["veg", "jain", "eggetarian", "nonveg"] as DietType[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDiet(d)}
                  className={`rounded-xl border py-2 text-xs font-bold uppercase transition ${
                    diet === d
                      ? "border-brand-500 bg-brand-500/20 text-brand-300"
                      : "border-white/10 bg-obsidian-950 text-slate-400 hover:text-white"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-300">
              Restricted Allergens
            </label>
            <div className="flex flex-wrap gap-2">
              {ALLERGEN_OPTIONS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition ${
                      active
                        ? "bg-red-500/20 text-red-300 ring-1 ring-red-500/40"
                        : "bg-obsidian-950 text-slate-400 ring-1 ring-white/10 hover:text-white"
                    }`}
                  >
                    {active ? "✕ " : ""}{a.replace(/_/g, " ")}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-bold text-white shadow-glow hover:bg-brand-400 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Preferences
          </button>
        </form>

        {/* Address Manager */}
        <div className="glass-panel rounded-3xl p-6 lg:col-span-5 space-y-4">
          <div className="flex items-center gap-2 text-brand-400 text-xs font-bold uppercase tracking-wider">
            <MapPin className="h-4 w-4" /> Saved Addresses
          </div>

          <div className="space-y-2.5">
            {(user?.profile.addresses || []).length === 0 ? (
              <p className="text-xs text-slate-500">No addresses saved yet.</p>
            ) : (
              user?.profile.addresses.map((addr) => (
                <div
                  key={addr.id}
                  className="flex items-start justify-between rounded-xl border border-white/10 bg-obsidian-950 p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-white">
                      {addr.label}{" "}
                      {addr.is_default && (
                        <span className="ml-1 rounded bg-brand-500/20 px-1.5 py-0.5 text-[10px] text-brand-300">
                          Default
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-slate-300">{addr.line1}</p>
                    <p className="text-slate-400">
                      {[addr.area, addr.city, addr.pincode].filter(Boolean).join(", ")}
                    </p>
                  </div>
                  {addr.id && (
                    <button
                      onClick={() => void handleDeleteAddress(addr.id!)}
                      className="text-slate-500 hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAddAddress} className="border-t border-white/10 pt-4 space-y-2.5">
            <p className="text-xs font-semibold text-slate-300">Add New Address</p>
            <input
              type="text"
              value={addrLabel}
              onChange={(e) => setAddrLabel(e.target.value)}
              placeholder="Label (Home, Work)"
              className="w-full rounded-lg border border-white/10 bg-obsidian-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
            />
            <input
              type="text"
              required
              value={addrLine1}
              onChange={(e) => setAddrLine1(e.target.value)}
              placeholder="Street / Flat / Building"
              className="w-full rounded-lg border border-white/10 bg-obsidian-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={addrArea}
                onChange={(e) => setAddrArea(e.target.value)}
                placeholder="Area"
                className="rounded-lg border border-white/10 bg-obsidian-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
              />
              <input
                type="text"
                value={addrPin}
                onChange={(e) => setAddrPin(e.target.value)}
                placeholder="Pincode"
                className="rounded-lg border border-white/10 bg-obsidian-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
              />
            </div>
            <input
              type="text"
              value={addrCity}
              onChange={(e) => setAddrCity(e.target.value)}
              placeholder="City"
              className="w-full rounded-lg border border-white/10 bg-obsidian-950 px-3 py-2 text-xs text-white focus:border-brand-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-brand-500/40 bg-brand-500/15 py-2 text-xs font-bold text-brand-300 hover:bg-brand-500 hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Add Address
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
