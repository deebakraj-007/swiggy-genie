import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  MapPin,
  Plus,
  ShoppingBag,
  Star,
  Timer,
} from "lucide-react";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import { Dish, Restaurant } from "../types";
import { DietBadge, FoodVisual, GuardrailPill, SpiceBadge } from "../components/FoodVisual";

export const RestaurantMenuPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { cart, addItem } = useCart();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState("All");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    const restId = Number(id);
    if (!restId) return;
    setLoading(true);
    api
      .menu(restId, { include_restricted: true, limit: 300 })
      .then((res) => {
        setRestaurant(res.restaurant);
        setDishes(res.dishes);
      })
      .catch(() => setRestaurant(null))
      .finally(() => setLoading(false));
  }, [id]);

  const categories = useMemo(() => {
    const set = new Set<string>(["All"]);
    dishes.forEach((d) => set.add(d.category || "Main Course"));
    return Array.from(set);
  }, [dishes]);

  const visibleDishes = useMemo(() => {
    if (category === "All") return dishes;
    return dishes.filter((d) => (d.category || "Main Course") === category);
  }, [dishes, category]);

  const handleAdd = async (dish: Dish) => {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: `/restaurants/${id}` } });
      return;
    }
    try {
      await addItem(dish.id, 1, false);
      setFeedback({ type: "ok", text: `Added "${dish.name}" to your cart.` });
    } catch (err) {
      if (err instanceof ApiError && err.code === "different_restaurant") {
        const confirmSwitch = window.confirm(
          `${err.message}\n\nReplace your current cart with items from ${restaurant?.name}?`
        );
        if (confirmSwitch) {
          try {
            await addItem(dish.id, 1, true);
            setFeedback({ type: "ok", text: `Switched cart and added "${dish.name}".` });
          } catch (switchErr) {
            setFeedback({
              type: "err",
              text: switchErr instanceof Error ? switchErr.message : "Could not switch cart.",
            });
          }
        }
        return;
      }
      setFeedback({ type: "err", text: err instanceof Error ? err.message : "Could not add dish." });
    }
    window.setTimeout(() => setFeedback(null), 4000);
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
      </div>
    );
  }

  if (!restaurant) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center">
        <h2 className="font-display text-2xl font-bold text-white">Restaurant not found</h2>
        <Link to="/restaurants" className="mt-4 inline-block text-sm font-semibold text-brand-400">
          ← Back to Restaurants
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to="/restaurants"
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Restaurants
      </Link>

      {/* Hero header */}
      <div className="glass-panel overflow-hidden rounded-3xl">
        <div className="grid md:grid-cols-12">
          <div className="md:col-span-4">
            <FoodVisual
              imageUrl={restaurant.image_url}
              title={restaurant.name}
              subtitle={restaurant.cuisine}
              className="h-56 w-full md:h-full"
            />
          </div>
          <div className="p-6 md:col-span-8">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  restaurant.is_open ? "bg-emerald-500/20 text-emerald-300" : "bg-red-500/20 text-red-300"
                }`}
              >
                {restaurant.is_open ? "OPEN NOW" : "CLOSED — Orders Blocked"}
              </span>
              {restaurant.is_veg_only && (
                <span className="rounded-full bg-green-500/20 px-2.5 py-0.5 text-[11px] font-bold text-green-300">
                  Pure Veg
                </span>
              )}
              {restaurant.is_jain_available && (
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  Jain Options
                </span>
              )}
            </div>
            <h1 className="mt-2 font-display text-3xl font-bold text-white">{restaurant.name}</h1>
            <p className="mt-1 text-sm text-brand-300 font-medium">{restaurant.cuisine}</p>
            {restaurant.description && (
              <p className="mt-3 text-sm text-slate-300">{restaurant.description}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-5 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1">
                <Star className="h-4 w-4 text-emerald-400 fill-current" />
                <strong>{restaurant.rating.toFixed(1)}</strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <Timer className="h-4 w-4 text-brand-400" />
                ~{restaurant.avg_prep_time_mins} mins
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-4 w-4 text-brand-400" />
                {restaurant.address || `${restaurant.area}, ${restaurant.city}`}
              </span>
              <span>Delivery fee: ₹{restaurant.delivery_fee.toFixed(0)}</span>
            </div>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`mt-4 flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
              : "bg-red-500/15 text-red-300 ring-1 ring-red-500/30"
          }`}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          {feedback.text}
        </div>
      )}

      {/* Category pills */}
      <div className="mt-6 flex flex-wrap gap-2">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              category === cat
                ? "bg-brand-500 text-white"
                : "bg-obsidian-800 text-slate-300 hover:bg-obsidian-700 hover:text-white"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Dishes grid */}
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {visibleDishes.map((dish) => {
          const blocked = !dish.eligible_for_user || !restaurant.is_open;
          return (
            <div
              key={dish.id}
              className={`flex gap-4 rounded-2xl border p-4 transition ${
                blocked
                  ? "border-red-500/20 bg-obsidian-900/50 opacity-80"
                  : "border-white/10 bg-obsidian-900 hover:border-brand-500/40"
              }`}
            >
              <FoodVisual
                imageUrl={dish.image_url}
                title={dish.name}
                subtitle={dish.category}
                className="h-24 w-24 shrink-0 rounded-xl"
              />
              <div className="flex min-w-0 flex-1 flex-col justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <DietBadge diet={dish.diet_type} jain={dish.is_jain_friendly} compact />
                    <SpiceBadge level={dish.spice_level} />
                  </div>
                  <h3 className="mt-1.5 truncate text-sm font-bold text-white">{dish.name}</h3>
                  {dish.description && (
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">{dish.description}</p>
                  )}
                  {dish.allergens.length > 0 && (
                    <p className="mt-1 text-[11px] text-amber-300/90">
                      Allergens: {dish.allergens.join(", ")}
                    </p>
                  )}
                  {!dish.eligible_for_user && dish.ineligibility_reasons.length > 0 && (
                    <div className="mt-2">
                      <GuardrailPill reasons={dish.ineligibility_reasons} />
                    </div>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <div>
                    <span className="font-display text-base font-bold text-white">
                      ₹{dish.price.toFixed(0)}
                    </span>
                    <span className="ml-2 text-[11px] text-slate-400">
                      {dish.prep_time_mins} mins
                    </span>
                  </div>
                  <button
                    onClick={() => void handleAdd(dish)}
                    disabled={!restaurant.is_open || !dish.is_available || !dish.eligible_for_user}
                    className="inline-flex items-center gap-1 rounded-xl bg-brand-500 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-brand-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {!restaurant.is_open ? "Closed" : !dish.eligible_for_user ? "Blocked" : "Add"}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Floating Cart Bar */}
      {cart.item_count > 0 && (
        <div className="fixed bottom-5 right-5 z-40">
          <Link
            to="/cart"
            className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-brand-500 to-brand-600 px-5 py-3.5 text-sm font-bold text-white shadow-glow transition hover:scale-105"
          >
            <ShoppingBag className="h-5 w-5" />
            <span>
              {cart.item_count} item(s) · ₹{cart.total.toFixed(0)}
            </span>
            <span className="rounded-lg bg-white/20 px-2 py-0.5 text-xs">View Cart →</span>
          </Link>
        </div>
      )}
    </div>
  );
};
