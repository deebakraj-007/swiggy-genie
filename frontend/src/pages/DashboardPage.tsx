import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Database,
  Package,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Wallet,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { api } from "../lib/api";
import { Order, PlatformStats } from "../types";

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { cart } = useCart();
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);

  useEffect(() => {
    api.stats().then(setStats).catch(() => {});
    api.orders().then((r) => setOrders(r.orders)).catch(() => {});
  }, []);

  const activeOrder = orders.find((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED");

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 via-brand-500 to-amber-500 p-8 text-white shadow-glow">
        <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/80">
              Welcome back
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">
              {user?.full_name || "Foodie"}
            </h1>
            <p className="mt-2 max-w-xl text-sm text-white/90">
              Diet guardrail: <strong className="uppercase">{user?.profile.diet}</strong>
              {user?.profile.allergens.length
                ? ` · Blocking: ${user.profile.allergens.join(", ")}`
                : " · No allergen blocks"}
              {user?.profile.city ? ` · ${user.profile.city}` : ""}
            </p>
          </div>
          <Link
            to="/chat"
            className="inline-flex items-center gap-2 self-start rounded-xl bg-obsidian-950 px-5 py-3 text-sm font-bold text-white transition hover:bg-obsidian-800 md:self-auto"
          >
            <Sparkles className="h-4 w-4 text-brand-400" />
            Ask Genie to Order
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {stats && !stats.dataset_loaded && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          <Database className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold text-amber-100">Official Twiggy dataset not imported yet</p>
            <p className="mt-1 text-amber-200/80">
              No synthetic records were inserted. Import the provided Twiggy ZIP using:{" "}
              <code className="rounded bg-black/40 px-2 py-0.5 text-xs">
                python backend/scripts/import_dataset.py --zip data/twiggy_dataset.zip
              </code>
            </p>
          </div>
        </div>
      )}

      {/* Metrics */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Restaurants</span>
            <Store className="h-4 w-4 text-brand-400" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold text-white">{stats?.restaurants ?? "—"}</p>
          <p className="mt-1 text-xs text-slate-400">{stats?.open_restaurants ?? 0} currently open</p>
        </div>
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Active Cart</span>
            <ShoppingBag className="h-4 w-4 text-brand-400" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold text-white">₹{cart.total.toFixed(0)}</p>
          <p className="mt-1 text-xs text-slate-400">{cart.item_count} item(s) in cart</p>
        </div>
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Orders Placed</span>
            <Package className="h-4 w-4 text-brand-400" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold text-white">{orders.length}</p>
          <p className="mt-1 text-xs text-slate-400">{activeOrder ? `Live: ${activeOrder.status}` : "No active deliveries"}</p>
        </div>
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Default Budget</span>
            <Wallet className="h-4 w-4 text-brand-400" />
          </div>
          <p className="mt-2 font-display text-3xl font-bold text-white">
            ₹{(user?.profile.default_budget ?? 500).toFixed(0)}
          </p>
          <p className="mt-1 text-xs text-emerald-400 flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5" /> Guardrails enabled
          </p>
        </div>
      </div>

      {/* Quick actions + recent orders */}
      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <div className="glass-panel rounded-2xl p-6 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-white">Recent Orders</h2>
            <Link to="/orders" className="text-xs font-semibold text-brand-400 hover:text-brand-300">
              View all →
            </Link>
          </div>
          {orders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 p-8 text-center">
              <Package className="mx-auto h-8 w-8 text-slate-500" />
              <p className="mt-2 text-sm text-slate-300">You haven't placed any orders yet.</p>
              <Link
                to="/chat"
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-400 hover:text-brand-300"
              >
                <Sparkles className="h-4 w-4" /> Start a chat with Genie
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {orders.slice(0, 4).map((o) => (
                <Link
                  key={o.id}
                  to={`/orders/${o.id}`}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-obsidian-900/70 p-4 transition hover:border-brand-500/40"
                >
                  <div>
                    <p className="text-sm font-bold text-white">{o.restaurant?.name || o.order_number}</p>
                    <p className="text-xs text-slate-400">
                      {o.order_number} · {o.items.length} dish(es)
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="inline-block rounded-full bg-brand-500/15 px-2.5 py-0.5 text-[11px] font-bold text-brand-300">
                      {o.status}
                    </span>
                    <p className="mt-1 text-sm font-bold text-white">₹{o.total.toFixed(0)}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="glass-panel rounded-2xl p-6">
          <h2 className="mb-4 font-display text-lg font-bold text-white">Quick Genie Prompts</h2>
          <div className="space-y-2.5">
            {[
              "Order something spicy under ₹300 that arrives in 30 minutes.",
              "Show me top-rated veg restaurants nearby.",
              "What is in my cart right now?",
              "Track my latest order status.",
            ].map((prompt) => (
              <Link
                key={prompt}
                to="/chat"
                state={{ initialPrompt: prompt }}
                className="block rounded-xl border border-white/10 bg-obsidian-900/70 p-3 text-xs text-slate-200 transition hover:border-brand-500/40 hover:text-white"
              >
                “{prompt}”
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
