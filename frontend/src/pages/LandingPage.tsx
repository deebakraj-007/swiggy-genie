import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Lock,
  ShieldCheck,
  Sparkles,
  Store,
  Timer,
  Wrench,
} from "lucide-react";
import { api } from "../lib/api";
import { PlatformStats } from "../types";
import { useAuth } from "../context/AuthContext";

const FEATURES = [
  {
    icon: Sparkles,
    title: "Natural-Language Ordering",
    desc: 'Say "spicy vegetarian under ₹300 in 30 mins, no peanuts" and Genie searches, filters, and builds your cart.',
  },
  {
    icon: ShieldCheck,
    title: "Backend-Enforced Safety",
    desc: "Dietary preferences, allergen exclusions, closed-restaurant blocking, and prompt-injection defense run deterministically on the server.",
  },
  {
    icon: Lock,
    title: "Two-Step Confirmation",
    desc: "Every order generates a cryptographic cart-bound confirmation ID with expiry before placement. High-value orders (> ₹2,000) require extra YES.",
  },
  {
    icon: Wrench,
    title: "Official MCP Server (/mcp)",
    desc: "All 8 commerce tools exposed over Streamable HTTP with Bearer authentication — ready for MCP Inspector and automated evaluation.",
  },
  {
    icon: Timer,
    title: "Live Order Tracking",
    desc: "Follow orders across PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED with a built-in status simulator.",
  },
  {
    icon: Bot,
    title: "Gemini Tool Calling",
    desc: "Powered by Google Gemini with streaming SSE responses, transparent tool-call badges, and real-time cart synchronization.",
  },
];

export const LandingPage: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const [stats, setStats] = useState<PlatformStats | null>(null);

  useEffect(() => {
    api.stats().then(setStats).catch(() => setStats(null));
  }, []);

  return (
    <div className="min-h-[calc(100vh-4rem)] overflow-hidden">
      {/* Hero */}
      <section className="relative bg-grid pb-20 pt-16 sm:pt-24">
        <div className="pointer-events-none absolute -top-24 left-1/2 h-[520px] w-[720px] -translate-x-1/2 rounded-full bg-brand-500/20 blur-[120px]" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55 }}
              className="lg:col-span-7"
            >
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-brand-500/30 bg-brand-500/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-brand-300">
                <Sparkles className="h-3.5 w-3.5" />
                Powered by Gemini AI & Model Context Protocol
              </div>
              <h1 className="font-display text-4xl font-bold leading-[1.08] tracking-tight text-white sm:text-6xl">
                Cravings, answered in{" "}
                <span className="bg-gradient-to-r from-brand-300 via-brand-500 to-amber-400 bg-clip-text text-transparent">
                  one sentence.
                </span>
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-300">
                Meet <strong className="text-white">Twiggy Genie</strong> — your safety-first AI food ordering concierge. Discover dishes, respect allergies and diet strictly, edit your cart in conversation, and place confirmed orders effortlessly.
              </p>

              <div className="mt-8 flex flex-wrap gap-3.5">
                <Link
                  to={isAuthenticated ? "/chat" : "/register"}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-6 py-3.5 text-sm font-bold text-white shadow-glow transition hover:from-brand-400 hover:to-brand-500"
                >
                  {isAuthenticated ? "Open Genie AI Chat" : "Start Ordering with Genie"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/restaurants"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-obsidian-800/80 px-6 py-3.5 text-sm font-semibold text-white transition hover:border-brand-500/50 hover:bg-obsidian-700"
                >
                  <Store className="h-4 w-4 text-brand-400" />
                  Browse Restaurants
                </Link>
              </div>

              <div className="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t border-white/10 pt-6">
                <div>
                  <p className="font-display text-2xl font-bold text-white">
                    {stats?.restaurants ? stats.restaurants : "120"}
                  </p>
                  <p className="text-xs text-slate-400">
                    {stats?.dataset_loaded ? "Live Restaurants" : "Target Restaurants"}
                  </p>
                </div>
                <div>
                  <p className="font-display text-2xl font-bold text-brand-400">
                    {stats?.dishes ? stats.dishes.toLocaleString() : "3,000"}
                  </p>
                  <p className="text-xs text-slate-400">
                    {stats?.dataset_loaded ? "Live Dishes" : "Target Dishes"}
                  </p>
                </div>
                <div>
                  <p className="font-display text-2xl font-bold text-white">8</p>
                  <p className="text-xs text-slate-400">Typed MCP Tools</p>
                </div>
              </div>
            </motion.div>

            {/* Interactive chat preview card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, delay: 0.1 }}
              className="lg:col-span-5"
            >
              <div className="glass-panel rounded-3xl p-5 shadow-card">
                <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-500 text-white">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-white">Genie Assistant</p>
                      <p className="text-[11px] text-emerald-400">● Guardrails Active</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-slate-300">
                    Preview Flow
                  </span>
                </div>

                <div className="space-y-3 text-sm">
                  <div className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-brand-500 px-4 py-2.5 text-white">
                    Order something spicy under ₹300 that arrives in 30 minutes. No peanuts. I'm vegetarian.
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md bg-obsidian-800 px-2 py-1 text-[11px] font-mono text-brand-300 ring-1 ring-brand-500/20">
                      <Wrench className="h-3 w-3" /> search_restaurants
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-obsidian-800 px-2 py-1 text-[11px] font-mono text-emerald-300 ring-1 ring-emerald-500/20">
                      <CheckCircle2 className="h-3 w-3" /> veg + no-peanuts enforced
                    </span>
                  </div>
                  <div className="max-w-[92%] rounded-2xl rounded-tl-sm border border-white/10 bg-obsidian-800 px-4 py-3 text-slate-200">
                    Found peanut-free spicy vegetarian dishes under ₹300 delivering in ≤30 mins! Reply to add any dish, say <strong className="text-white">"Make it two"</strong> to adjust, and I'll generate a confirmation preview before placing your order.
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Feature Grid (Crisp white contrast section) */}
      <section className="bg-white py-20 text-obsidian-950">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-600">
              Built for production & evaluation
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Every rule enforced in code, not just prompts.
            </h2>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-lg"
              >
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-500/10 text-brand-600">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-display text-lg font-bold text-obsidian-950">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
