import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Database, Filter, MapPin, Search, Star, Timer } from "lucide-react";
import { api } from "../lib/api";
import { Restaurant } from "../types";
import { FoodVisual } from "../components/FoodVisual";

export const RestaurantsPage: React.FC = () => {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const [cuisine, setCuisine] = useState("");
  const [diet, setDiet] = useState("");
  const [spice, setSpice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [maxPrep, setMaxPrep] = useState("");
  const [openOnly, setOpenOnly] = useState(false);

  const [cities, setCities] = useState<string[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);

  useEffect(() => {
    api
      .filters()
      .then((f) => {
        setCities(f.cities);
        setCuisines(f.cuisines);
      })
      .catch(() => {});
  }, []);

  const fetchRestaurants = async () => {
    setLoading(true);
    try {
      const res = await api.restaurants({
        query: query || undefined,
        city: city || undefined,
        cuisine: cuisine || undefined,
        diet: diet || undefined,
        spice_level: spice || undefined,
        max_price: maxPrice ? Number(maxPrice) : undefined,
        max_prep_time: maxPrep ? Number(maxPrep) : undefined,
        open_only: openOnly,
        limit: 120,
      });
      setRestaurants(res.restaurants);
      setNotice(res.notice || null);
    } catch {
      setRestaurants([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchRestaurants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, cuisine, diet, spice, openOnly]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Explore Restaurants</h1>
          <p className="mt-1 text-sm text-slate-400">
            Browse real catalog restaurants & menus filtered by your safety profile
          </p>
        </div>
        <span className="text-xs font-semibold text-brand-300">
          {loading ? "Loading..." : `${restaurants.length} restaurant(s)`}
        </span>
      </div>

      {/* Filters bar */}
      <div className="glass-panel mb-6 rounded-2xl p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void fetchRestaurants()}
              placeholder="Search restaurant, dish, cuisine..."
              className="w-full rounded-xl border border-white/10 bg-obsidian-950 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
            />
          </div>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-xl border border-white/10 bg-obsidian-950 px-3 py-2 text-sm text-white focus:border-brand-500 focus:outline-none md:col-span-2"
          >
            <option value="">All Cities</option>
            {cities.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            className="rounded-xl border border-white/10 bg-obsidian-950 px-3 py-2 text-sm text-white focus:border-brand-500 focus:outline-none md:col-span-2"
          >
            <option value="">All Cuisines</option>
            {cuisines.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={diet}
            onChange={(e) => setDiet(e.target.value)}
            className="rounded-xl border border-white/10 bg-obsidian-950 px-3 py-2 text-sm text-white focus:border-brand-500 focus:outline-none md:col-span-2"
          >
            <option value="">Any Diet</option>
            <option value="veg">Vegetarian</option>
            <option value="jain">Jain-Friendly</option>
            <option value="eggetarian">Eggetarian</option>
            <option value="nonveg">Non-Veg</option>
          </select>
          <select
            value={spice}
            onChange={(e) => setSpice(e.target.value)}
            className="rounded-xl border border-white/10 bg-obsidian-950 px-3 py-2 text-sm text-white focus:border-brand-500 focus:outline-none md:col-span-2"
          >
            <option value="">Any Spice</option>
            <option value="mild">Mild</option>
            <option value="medium">Medium</option>
            <option value="spicy">Spicy</option>
            <option value="extra_spicy">Extra Spicy</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input
            type="number"
            min={1}
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder="Max dish price (₹)"
            className="w-44 rounded-lg border border-white/10 bg-obsidian-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
          />
          <input
            type="number"
            min={5}
            value={maxPrep}
            onChange={(e) => setMaxPrep(e.target.value)}
            placeholder="Max prep mins"
            className="w-36 rounded-lg border border-white/10 bg-obsidian-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none"
          />
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
              className="rounded border-white/20 accent-brand-500"
            />
            Open now only
          </label>
          <button
            onClick={() => void fetchRestaurants()}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-1.5 text-xs font-bold text-white hover:bg-brand-400"
          >
            <Filter className="h-3.5 w-3.5" />
            Apply Filters
          </button>
        </div>
      </div>

      {/* Results */}
      {loading ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-72 animate-pulse rounded-2xl bg-obsidian-800/70" />
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="glass-panel rounded-2xl p-12 text-center">
          <Database className="mx-auto h-10 w-10 text-amber-400" />
          <h3 className="mt-3 font-display text-lg font-bold text-white">No restaurants available</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
            {notice || "Try loosening your search filters."}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {restaurants.map((rest) => (
            <Link
              key={rest.id}
              to={`/restaurants/${rest.id}`}
              className="group overflow-hidden rounded-2xl border border-white/10 bg-obsidian-900 transition hover:-translate-y-1 hover:border-brand-500/50 hover:shadow-card"
            >
              <div className="relative">
                <FoodVisual
                  imageUrl={rest.image_url}
                  title={rest.name}
                  subtitle={rest.cuisine}
                  className="h-44 w-full transition duration-300 group-hover:scale-[1.03]"
                />
                <span
                  className={`absolute right-3 top-3 rounded-full px-2.5 py-0.5 text-[11px] font-bold backdrop-blur ${
                    rest.is_open
                      ? "bg-emerald-500/90 text-white"
                      : "bg-red-600/90 text-white"
                  }`}
                >
                  {rest.is_open ? "OPEN" : "CLOSED"}
                </span>
                {rest.is_veg_only && (
                  <span className="absolute left-3 top-3 rounded-full bg-green-600/90 px-2.5 py-0.5 text-[10px] font-bold text-white">
                    PURE VEG
                  </span>
                )}
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="truncate font-display text-lg font-bold text-white group-hover:text-brand-400">
                    {rest.name}
                  </h3>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-400">
                    <Star className="h-3 w-3 fill-current" />
                    {rest.rating.toFixed(1)}
                  </span>
                </div>
                <p className="mt-1 truncate text-xs text-slate-400">{rest.cuisine}</p>
                <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-3 text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-brand-400" />
                    {rest.area ? `${rest.area}, ` : ""}{rest.city}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Timer className="h-3.5 w-3.5 text-brand-400" />
                    {rest.avg_prep_time_mins} mins
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};
