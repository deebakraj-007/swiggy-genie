import React from "react";
import { Flame, Leaf, ShieldAlert, UtensilsCrossed } from "lucide-react";

export const DietBadge: React.FC<{ diet: string; jain?: boolean; compact?: boolean }> = ({
  diet,
  jain,
  compact = false,
}) => {
  const d = (diet || "").toLowerCase();
  if (jain || d === "jain") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-400 ring-1 ring-emerald-500/30">
        <Leaf className="h-3 w-3" />
        {compact ? "Jain" : "Jain-Friendly"}
      </span>
    );
  }
  if (d === "veg") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-green-500/15 px-2 py-0.5 text-[11px] font-semibold text-green-400 ring-1 ring-green-500/30">
        <span className="h-2 w-2 rounded-full bg-green-400" />
        Veg
      </span>
    );
  }
  if (d === "eggetarian") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/30">
        <span className="h-2 w-2 rounded-full bg-amber-400" />
        Egg
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-400 ring-1 ring-red-500/30">
      <span className="h-2 w-2 rounded-full bg-red-400" />
      Non-Veg
    </span>
  );
};

export const SpiceBadge: React.FC<{ level: string }> = ({ level }) => {
  const s = (level || "medium").toLowerCase();
  const isHot = s.includes("spicy") || s.includes("hot") || s.includes("fiery");
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
        isHot
          ? "bg-orange-500/20 text-orange-300 ring-1 ring-orange-500/30"
          : "bg-slate-700/60 text-slate-300"
      }`}
    >
      <Flame className={`h-3 w-3 ${isHot ? "text-orange-400" : "text-slate-400"}`} />
      {s.replace(/_/g, " ")}
    </span>
  );
};

export const FoodVisual: React.FC<{
  imageUrl?: string;
  title: string;
  subtitle?: string;
  className?: string;
}> = ({ imageUrl, title, subtitle, className = "h-40 w-full" }) => {
  const [broken, setBroken] = React.useState(false);

  if (imageUrl && !broken) {
    return (
      <img
        src={imageUrl}
        alt={title}
        onError={() => setBroken(true)}
        className={`object-cover ${className}`}
        loading="lazy"
      />
    );
  }

  return (
    <div
      className={`flex flex-col items-center justify-center bg-gradient-to-br from-brand-600/25 via-obsidian-800 to-obsidian-900 p-4 text-center ${className}`}
    >
      <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-500/20 text-brand-400 ring-1 ring-brand-500/30">
        <UtensilsCrossed className="h-5 w-5" />
      </div>
      <span className="line-clamp-1 text-xs font-semibold text-white/90">{subtitle || title}</span>
    </div>
  );
};

export const GuardrailPill: React.FC<{ reasons: string[] }> = ({ reasons }) => (
  <div className="flex items-start gap-1.5 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-xs text-red-300 ring-1 ring-red-500/30">
    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
    <span>{reasons.join(" ")}</span>
  </div>
);
