import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  CheckCircle2,
  ChefHat,
  FastForward,
  Package,
  Truck,
  XCircle,
} from "lucide-react";
import { api } from "../lib/api";
import { Order } from "../types";

const LIFECYCLE = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

const STEP_LABELS: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  PLACED: { label: "Placed", icon: Package },
  ACCEPTED: { label: "Accepted", icon: CheckCircle2 },
  PREPARING: { label: "Preparing", icon: ChefHat },
  OUT_FOR_DELIVERY: { label: "Out for Delivery", icon: Truck },
  DELIVERED: { label: "Delivered", icon: CheckCircle2 },
};

export const OrdersPage: React.FC = () => {
  const { id } = useParams();
  const [orders, setOrders] = useState<Order[]>([]);
  const [selected, setSelected] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadOrders = async (preferId?: number) => {
    setLoading(true);
    try {
      const res = await api.orders();
      setOrders(res.orders);
      if (preferId) {
        const match = res.orders.find((o) => o.id === preferId);
        if (match) setSelected(match);
      } else if (id) {
        const match = res.orders.find((o) => o.id === Number(id));
        setSelected(match || res.orders[0] || null);
      } else {
        setSelected(res.orders[0] || null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrders(id ? Number(id) : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleAdvance = async (orderId: number) => {
    setBusy(true);
    setMessage(null);
    try {
      const updated = await api.advanceOrder(orderId);
      setSelected(updated);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setMessage(`Simulated status transition → ${updated.status}`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not advance status.");
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (orderId: number) => {
    if (!window.confirm("Cancel this order?")) return;
    setBusy(true);
    setMessage(null);
    try {
      const updated = await api.cancelOrder(orderId, "Cancelled by user via Order Tracking");
      setSelected(updated);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setMessage(`Order ${updated.order_number} cancelled.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not cancel order.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="font-display text-3xl font-bold text-white">Order Tracking</h1>
        <p className="mt-1 text-sm text-slate-400">
          Track live lifecycle stages and test transitions with the built-in status simulator
        </p>
      </div>

      {orders.length === 0 ? (
        <div className="glass-panel rounded-3xl p-14 text-center">
          <Package className="mx-auto h-10 w-10 text-slate-500" />
          <h2 className="mt-3 font-display text-xl font-bold text-white">No orders yet</h2>
          <p className="mt-1 text-sm text-slate-400">
            Place your first confirmed order via Genie AI or any restaurant menu.
          </p>
          <Link
            to="/restaurants"
            className="mt-5 inline-block rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-400"
          >
            Browse Restaurants
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Orders List */}
          <div className="space-y-3 lg:col-span-4">
            {orders.map((o) => (
              <button
                key={o.id}
                onClick={() => {
                  setSelected(o);
                  setMessage(null);
                }}
                className={`w-full rounded-2xl border p-4 text-left transition ${
                  selected?.id === o.id
                    ? "border-brand-500 bg-brand-500/10"
                    : "border-white/10 bg-obsidian-900 hover:border-white/25"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-300">{o.order_number}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      o.status === "CANCELLED"
                        ? "bg-red-500/20 text-red-300"
                        : o.status === "DELIVERED"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-brand-500/20 text-brand-300"
                    }`}
                  >
                    {o.status}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-bold text-white">
                  {o.restaurant?.name || "Restaurant"}
                </p>
                <div className="mt-1 flex justify-between text-xs text-slate-400">
                  <span>{o.items.length} item(s)</span>
                  <span className="font-semibold text-white">₹{o.total.toFixed(0)}</span>
                </div>
              </button>
            ))}
          </div>

          {/* Selected Order Detail */}
          {selected && (
            <div className="glass-panel rounded-3xl p-6 lg:col-span-8">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <span className="font-mono text-xs text-brand-300">{selected.order_number}</span>
                  <h2 className="mt-0.5 font-display text-2xl font-bold text-white">
                    {selected.restaurant?.name || "Order Details"}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Placed on {new Date(selected.placed_at).toLocaleString()}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {selected.status !== "DELIVERED" && selected.status !== "CANCELLED" && (
                    <button
                      disabled={busy}
                      onClick={() => void handleAdvance(selected.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2 text-xs font-bold text-white hover:bg-brand-400 disabled:opacity-50"
                    >
                      <FastForward className="h-3.5 w-3.5" />
                      Simulate Next Stage
                    </button>
                  )}
                  {["PLACED", "ACCEPTED", "PREPARING"].includes(selected.status) && (
                    <button
                      disabled={busy}
                      onClick={() => void handleCancel(selected.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs font-bold text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel Order
                    </button>
                  )}
                </div>
              </div>

              {message && (
                <div className="mt-4 rounded-xl bg-brand-500/15 px-3.5 py-2 text-xs font-semibold text-brand-200 ring-1 ring-brand-500/30">
                  {message}
                </div>
              )}

              {/* Lifecycle Stepper */}
              <div className="mt-6">
                {selected.status === "CANCELLED" ? (
                  <div className="flex items-center gap-2 rounded-2xl bg-red-500/10 p-4 text-sm font-semibold text-red-300 ring-1 ring-red-500/30">
                    <XCircle className="h-5 w-5" />
                    This order has been cancelled.
                  </div>
                ) : (
                  <div className="grid grid-cols-5 gap-2">
                    {LIFECYCLE.map((step, idx) => {
                      const currentIdx = LIFECYCLE.indexOf(selected.status);
                      const done = idx <= currentIdx;
                      const Icon = STEP_LABELS[step].icon;
                      return (
                        <div key={step} className="flex flex-col items-center text-center">
                          <div
                            className={`flex h-10 w-10 items-center justify-center rounded-full border-2 transition ${
                              done
                                ? "border-brand-500 bg-brand-500 text-white shadow-glow"
                                : "border-white/15 bg-obsidian-950 text-slate-500"
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </div>
                          <span
                            className={`mt-2 text-[10px] font-bold uppercase tracking-wider ${
                              done ? "text-brand-300" : "text-slate-500"
                            }`}
                          >
                            {STEP_LABELS[step].label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Items */}
              <div className="mt-6 rounded-2xl border border-white/10 bg-obsidian-950/70 p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Order Items
                </h3>
                <div className="mt-3 space-y-2 text-sm">
                  {selected.items.map((item) => (
                    <div key={item.id} className="flex justify-between text-slate-200">
                      <span>
                        {item.dish_name} × {item.quantity}
                      </span>
                      <span className="font-semibold">₹{item.line_total.toFixed(2)}</span>
                    </div>
                  ))}
                  <div className="border-t border-white/10 pt-2.5 flex justify-between font-bold text-white">
                    <span>Total Paid</span>
                    <span className="text-brand-400">₹{selected.total.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {/* History timeline */}
              <div className="mt-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Status History
                </h3>
                <div className="mt-2 space-y-2">
                  {selected.status_history.map((h, i) => (
                    <div key={i} className="flex items-start justify-between rounded-xl bg-obsidian-900 px-3.5 py-2.5 text-xs">
                      <div>
                        <span className="font-bold text-brand-300">{h.status}</span>
                        <span className="ml-2 text-slate-300">{h.note}</span>
                      </div>
                      <span className="shrink-0 text-slate-500">
                        {new Date(h.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
