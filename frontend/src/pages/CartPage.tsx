import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { api } from "../lib/api";
import { useCart } from "../context/CartContext";
import { OrderPreview } from "../types";
import { DietBadge, FoodVisual, GuardrailPill } from "../components/FoodVisual";

export const CartPage: React.FC = () => {
  const { cart, updateItem, removeItem, clearCart, refreshCart } = useCart();
  const navigate = useNavigate();

  const [instructions, setInstructions] = useState("");
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePreview = async () => {
    setError(null);
    setBusy(true);
    try {
      const p = await api.previewOrder({ special_instructions: instructions });
      setPreview(p);
      setHighValueChecked(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate preview.");
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    if (preview.requires_high_value_confirm && !highValueChecked) {
      setError("Please confirm the high-value order checkbox (> ₹2,000) before placing.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const order = await api.placeOrder({
        confirmation_id: preview.confirmation_id,
        user_confirmed: true,
        high_value_confirmed: preview.requires_high_value_confirm ? highValueChecked : false,
        special_instructions: instructions,
      });
      await refreshCart();
      navigate(`/orders/${order.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to place order.");
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const invalidatePreviewAnd = async (fn: () => Promise<unknown>) => {
    setPreview(null);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.");
    }
  };

  if (cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-obsidian-800 text-slate-400">
          <ShoppingBag className="h-8 w-8" />
        </div>
        <h1 className="font-display text-2xl font-bold text-white">Your cart is empty</h1>
        <p className="mt-2 text-sm text-slate-400">
          Explore restaurants or ask Genie AI to recommend safe dishes for you.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            to="/chat"
            className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-400"
          >
            Ask Genie AI
          </Link>
          <Link
            to="/restaurants"
            className="rounded-xl border border-white/10 bg-obsidian-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-obsidian-700"
          >
            Browse Restaurants
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Shopping Cart</h1>
          {cart.restaurant && (
            <p className="mt-1 text-sm text-brand-300">
              Ordering from{" "}
              <Link to={`/restaurants/${cart.restaurant.id}`} className="underline hover:text-brand-200">
                {cart.restaurant.name}
              </Link>
              {!cart.restaurant.is_open && (
                <span className="ml-2 rounded bg-red-500/20 px-2 py-0.5 text-xs font-bold text-red-300">
                  CLOSED
                </span>
              )}
            </p>
          )}
        </div>
        <button
          onClick={() => void invalidatePreviewAnd(clearCart)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20"
        >
          <Trash2 className="h-3.5 w-3.5" /> Clear Cart
        </button>
      </div>

      {error && (
        <div className="mb-5 flex items-start gap-2 rounded-xl bg-red-500/15 p-3.5 text-sm text-red-300 ring-1 ring-red-500/30">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {cart.guardrail_issues.length > 0 && (
        <div className="mb-5">
          <GuardrailPill reasons={cart.guardrail_issues} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Items list */}
        <div className="space-y-3 lg:col-span-7">
          {cart.items.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-4 rounded-2xl border border-white/10 bg-obsidian-900 p-4"
            >
              <FoodVisual
                imageUrl={item.image_url}
                title={item.dish_name}
                className="h-20 w-20 shrink-0 rounded-xl"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <DietBadge diet={item.diet_type} jain={item.is_jain_friendly} compact />
                </div>
                <h3 className="mt-1 truncate text-sm font-bold text-white">{item.dish_name}</h3>
                <p className="text-xs text-slate-400">₹{item.unit_price.toFixed(2)} each</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => void invalidatePreviewAnd(() => updateItem(item.id, item.quantity - 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-obsidian-800 text-slate-200 hover:bg-obsidian-700"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-6 text-center text-sm font-bold text-white">{item.quantity}</span>
                <button
                  onClick={() => void invalidatePreviewAnd(() => updateItem(item.id, item.quantity + 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-obsidian-800 text-slate-200 hover:bg-obsidian-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="w-20 text-right">
                <p className="font-display text-sm font-bold text-white">
                  ₹{item.line_total.toFixed(0)}
                </p>
                <button
                  onClick={() => void invalidatePreviewAnd(() => removeItem(item.id))}
                  className="mt-1 text-[11px] text-slate-500 hover:text-red-400"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}

          <div className="glass-panel rounded-2xl p-4">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Cooking / Delivery Instructions
            </label>
            <textarea
              rows={2}
              value={instructions}
              onChange={(e) => {
                setInstructions(e.target.value);
                setPreview(null);
              }}
              placeholder="Less oil, extra napkins, ring doorbell..."
              className="w-full rounded-xl border border-white/10 bg-obsidian-950 p-3 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Summary & Two-Step Confirmation */}
        <div className="lg:col-span-5">
          <div className="glass-panel rounded-3xl p-6 sticky top-24">
            <h2 className="font-display text-lg font-bold text-white">Order Summary</h2>
            <div className="mt-4 space-y-2.5 text-sm text-slate-300">
              <div className="flex justify-between">
                <span>Subtotal ({cart.item_count} items)</span>
                <span>₹{cart.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery Fee</span>
                <span>₹{cart.delivery_fee.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>GST / Taxes (5%)</span>
                <span>₹{cart.tax.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-t border-white/10 pt-3 text-lg font-bold text-white">
                <span>Total</span>
                <span className="text-brand-400">₹{cart.total.toFixed(2)}</span>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-xs text-emerald-300 ring-1 ring-emerald-500/20">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Two-step confirmation active: preview locks cart snapshot & expiry.
            </div>

            {!preview ? (
              <button
                onClick={() => void handlePreview()}
                disabled={busy || cart.guardrail_issues.length > 0}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 py-3.5 text-sm font-bold text-white shadow-glow transition hover:from-brand-400 hover:to-brand-500 disabled:opacity-50"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Step 1: Preview Order
              </button>
            ) : (
              <div className="mt-5 space-y-3 rounded-2xl border border-brand-500/40 bg-obsidian-950 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-brand-400 uppercase">Preview Ready</span>
                  <span className="font-mono text-slate-300">{preview.confirmation_id}</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Expires at {new Date(preview.expires_at).toLocaleTimeString()}
                </p>

                {preview.requires_high_value_confirm && (
                  <label className="flex cursor-pointer items-start gap-2 rounded-xl bg-amber-500/15 p-3 text-xs text-amber-200 ring-1 ring-amber-500/30">
                    <input
                      type="checkbox"
                      checked={highValueChecked}
                      onChange={(e) => setHighValueChecked(e.target.checked)}
                      className="mt-0.5 accent-amber-500"
                    />
                    <span>
                      This order exceeds <strong>₹2,000</strong> (₹{preview.total.toFixed(2)}). I explicitly confirm placing this high-value order.
                    </span>
                  </label>
                )}

                <button
                  onClick={() => void handlePlaceOrder()}
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-bold text-white transition hover:bg-emerald-400 disabled:opacity-60"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  Step 2: YES, Place Order
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
