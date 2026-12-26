import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Loader2,
  MessageSquarePlus,
  Minus,
  Plus,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Timer,
  Trash2,
  Wrench,
  XCircle,
} from "lucide-react";
import { api, streamChat } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useCart } from "../context/CartContext";
import {
  ChatMessage,
  Conversation,
  Dish,
  Order,
  OrderPreview,
  Restaurant,
  ToolCallEvent,
} from "../types";
import { DietBadge, FoodVisual, SpiceBadge } from "../components/FoodVisual";

interface RichCards {
  restaurants?: Restaurant[];
  dishes?: Dish[];
  preview?: OrderPreview;
  order?: Order;
}

export const ChatPage: React.FC = () => {
  const { user } = useAuth();
  const { cart, setCartDirect, refreshCart, addItem, updateItem, removeItem } = useCart();
  const location = useLocation();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [thinkingText, setThinkingText] = useState<string | null>(null);
  const [liveTools, setLiveTools] = useState<ToolCallEvent[]>([]);
  const [streamingReply, setStreamingReply] = useState("");
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);
  const initialPromptHandled = useRef(false);

  const showToast = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 3500);
  };

  const loadConversations = async () => {
    try {
      const res = await api.conversations();
      setConversations(res.conversations);
      return res.conversations;
    } catch {
      return [];
    }
  };

  const selectConversation = async (id: number) => {
    setActiveConvId(id);
    setSidebarOpen(false);
    try {
      const res = await api.messages(id);
      setMessages(res.messages);
    } catch {
      showToast("err", "Failed to load conversation history.");
    }
  };

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    const initial = (location.state as { initialPrompt?: string } | null)?.initialPrompt;
    if (initial && !initialPromptHandled.current) {
      initialPromptHandled.current = true;
      void handleSend(initial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingReply, liveTools, thinkingText]);

  const handleNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setLiveTools([]);
    setStreamingReply("");
    setThinkingText(null);
    setSidebarOpen(false);
  };

  const handleDeleteConv = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await api.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) {
        handleNewChat();
      }
    } catch {
      showToast("err", "Could not delete conversation.");
    }
  };

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text || sending) return;

    setInput("");
    setSending(true);
    setThinkingText("Thinking...");
    setLiveTools([]);
    setStreamingReply("");

    const userMsg: ChatMessage = { role: "user", content: text, tool_calls: [] };
    setMessages((prev) => [...prev, userMsg]);

    let finalReply = "";
    const collectedTools: ToolCallEvent[] = [];
    let collectedCards: RichCards = {};
    let modeLabel: string | undefined;

    try {
      await streamChat(text, activeConvId, {
        onConversation: (data) => {
          setActiveConvId(data.conversation_id);
        },
        onThinking: (data) => {
          setThinkingText(data.text);
        },
        onToolCall: (data) => {
          setThinkingText(null);
          const ev: ToolCallEvent = { name: data.name, args: data.args, status: "running" };
          collectedTools.push(ev);
          setLiveTools([...collectedTools]);
        },
        onToolResult: (data) => {
          const idx = collectedTools.findIndex((t) => t.name === data.name && t.status === "running");
          if (idx >= 0) {
            collectedTools[idx] = {
              ...collectedTools[idx],
              status: data.ok ? "ok" : "error",
              summary: data.summary,
            };
          } else {
            collectedTools.push({
              name: data.name,
              args: {},
              status: data.ok ? "ok" : "error",
              summary: data.summary,
            });
          }
          setLiveTools([...collectedTools]);
        },
        onCartUpdate: (updatedCart) => {
          setCartDirect(updatedCart);
        },
        onCards: (cards) => {
          collectedCards = { ...collectedCards, ...cards };
        },
        onToken: (data) => {
          setThinkingText(null);
          finalReply += data.text;
          setStreamingReply(finalReply);
        },
        onError: (data) => {
          finalReply = data.message;
          setStreamingReply(data.message);
          showToast("err", "Check notice in chat");
        },
        onDone: (meta) => {
          modeLabel = typeof meta.mode === "string" ? meta.mode : undefined;
        },
      });

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: finalReply || "Done.",
          tool_calls: [...collectedTools],
          metadata_json: { cards: collectedCards, mode: modeLabel },
        },
      ]);
      setStreamingReply("");
      setLiveTools([]);
      setThinkingText(null);
      await loadConversations();
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Streaming error.");
      setThinkingText(null);
    } finally {
      setSending(false);
    }
  };

  const handleQuickAddDish = async (dishId: number, dishName: string) => {
    try {
      await addItem(dishId, 1);
      showToast("ok", `Added ${dishName} to cart`);
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Blocked by guardrail");
    }
  };

  const handleConfirmPreview = async (preview: OrderPreview) => {
    try {
      const order = await api.placeOrder({
        confirmation_id: preview.confirmation_id,
        user_confirmed: true,
        high_value_confirmed: preview.requires_high_value_confirm,
      });
      await refreshCart();
      showToast("ok", `Order ${order.order_number} placed!`);
      navigate(`/orders/${order.id}`);
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Failed to place order");
    }
  };

  const suggestions = [
    "Order something spicy under ₹300 that arrives in 30 minutes.",
    "Show my cart",
    "Make it two",
    "Preview my order",
  ];

  return (
    <div className="relative flex h-[calc(100vh-4rem)] overflow-hidden bg-obsidian-950">
      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className={`fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-xl px-4 py-2 text-xs font-semibold shadow-lg ${
              toast.type === "ok"
                ? "bg-emerald-500 text-white"
                : "bg-red-500 text-white"
            }`}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Left Sidebar: Conversation History */}
      <aside
        className={`${
          sidebarOpen ? "fixed inset-y-16 left-0 z-40 flex" : "hidden lg:flex"
        } w-64 shrink-0 flex-col border-r border-white/10 bg-obsidian-900`}
      >
        <div className="p-3">
          <button
            onClick={handleNewChat}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-3 py-2.5 text-xs font-bold text-white transition hover:bg-brand-400"
          >
            <MessageSquarePlus className="h-4 w-4" />
            New Genie Chat
          </button>
        </div>

        <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          History
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-4">
          {conversations.length === 0 ? (
            <p className="px-2 py-4 text-xs text-slate-500">No conversations yet.</p>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => selectConversation(c.id)}
                className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs transition ${
                  activeConvId === c.id
                    ? "bg-brand-500/15 text-brand-300 ring-1 ring-brand-500/30"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                <span className="truncate pr-2">{c.title}</span>
                <Trash2
                  onClick={(e) => handleDeleteConv(c.id, e)}
                  className="h-3.5 w-3.5 shrink-0 opacity-0 transition hover:text-red-400 group-hover:opacity-100"
                />
              </button>
            ))
          )}
        </div>

        <div className="border-t border-white/10 p-3 text-[11px] text-slate-400">
          <div className="flex items-center gap-1.5 text-emerald-400 font-semibold">
            <ShieldCheck className="h-3.5 w-3.5" />
            Safety Guardrails ON
          </div>
          <p className="mt-1">
            Diet: <strong className="uppercase text-slate-200">{user?.profile.diet}</strong>
          </p>
          <p className="truncate">
            Allergens:{" "}
            <strong className="text-slate-200">
              {user?.profile.allergens.length ? user.profile.allergens.join(", ") : "None"}
            </strong>
          </p>
        </div>
      </aside>

      {/* Main Chat Column */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Chat Subheader */}
        <div className="flex items-center justify-between border-b border-white/10 bg-obsidian-900/60 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setSidebarOpen((v) => !v)}
              className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-slate-300 lg:hidden"
            >
              Chats
            </button>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-white">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white leading-tight">Genie AI Assistant</h1>
              <p className="text-[11px] text-slate-400">
                Streaming tool calling · Two-step order confirmation
              </p>
            </div>
          </div>
          <Link
            to="/cart"
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-obsidian-800 px-3 py-1.5 text-xs font-semibold text-white xl:hidden"
          >
            <ShoppingBag className="h-3.5 w-3.5 text-brand-400" />
            {cart.item_count} · ₹{cart.total.toFixed(0)}
          </Link>
        </div>

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
          {messages.length === 0 && !sending ? (
            <div className="mx-auto flex max-w-2xl flex-col items-center justify-center py-12 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-glow">
                <Sparkles className="h-8 w-8 text-white" />
              </div>
              <h2 className="font-display text-2xl font-bold text-white">
                What are you craving today?
              </h2>
              <p className="mt-2 max-w-md text-sm text-slate-400">
                Ask Genie naturally. Every recommendation is filtered against your{" "}
                <strong className="text-brand-300 uppercase">{user?.profile.diet}</strong> diet and allergen preferences on the backend.
              </p>
              <div className="mt-6 grid w-full gap-2.5 sm:grid-cols-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    onClick={() => void handleSend(s)}
                    className="rounded-xl border border-white/10 bg-obsidian-800/70 p-3.5 text-left text-xs text-slate-200 transition hover:border-brand-500/50 hover:bg-obsidian-800 hover:text-white"
                  >
                    “{s}”
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-5">
              {messages.map((msg, idx) => {
                const cards = (msg.metadata_json?.cards || {}) as RichCards;
                const mode = msg.metadata_json?.mode as string | undefined;
                const isUser = msg.role === "user";

                return (
                  <div key={idx} className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}>
                    {/* Tool Call Indicators */}
                    {!isUser && msg.tool_calls && msg.tool_calls.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {msg.tool_calls.map((tc, tIdx) => (
                          <span
                            key={tIdx}
                            title={tc.summary || JSON.stringify(tc.args)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-mono ring-1 ${
                              tc.status === "error"
                                ? "bg-red-500/10 text-red-300 ring-red-500/30"
                                : "bg-obsidian-800 text-brand-300 ring-brand-500/20"
                            }`}
                          >
                            {tc.status === "error" ? (
                              <XCircle className="h-3 w-3" />
                            ) : (
                              <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                            )}
                            {tc.name}
                          </span>
                        ))}
                      </div>
                    )}

                    <div
                      className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        isUser
                          ? "rounded-tr-sm bg-gradient-to-br from-brand-500 to-brand-600 text-white shadow-glow"
                          : "rounded-tl-sm border border-white/10 bg-obsidian-800/90 text-slate-100"
                      }`}
                    >
                      {msg.content}
                      {mode === "local-fallback" && (
                        <div className="mt-2 inline-block rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-mono text-amber-300">
                          mode: local-fallback
                        </div>
                      )}
                    </div>

                    {/* Restaurant Recommendation Cards */}
                    {cards.restaurants && cards.restaurants.length > 0 && (
                      <div className="mt-3 grid w-full gap-3 sm:grid-cols-2">
                        {cards.restaurants.map((rest) => (
                          <div
                            key={rest.id}
                            className="overflow-hidden rounded-2xl border border-white/10 bg-obsidian-900"
                          >
                            <FoodVisual
                              imageUrl={rest.image_url}
                              title={rest.name}
                              subtitle={rest.cuisine}
                              className="h-28 w-full"
                            />
                            <div className="p-3">
                              <div className="flex items-start justify-between gap-2">
                                <Link
                                  to={`/restaurants/${rest.id}`}
                                  className="text-sm font-bold text-white hover:text-brand-400"
                                >
                                  {rest.name}
                                </Link>
                                <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-bold text-emerald-400">
                                  <Star className="h-3 w-3 fill-current" />
                                  {rest.rating.toFixed(1)}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-slate-400 line-clamp-1">
                                {rest.cuisine} · {rest.avg_prep_time_mins} mins
                              </p>
                              {rest.matching_dishes && rest.matching_dishes.length > 0 && (
                                <div className="mt-2.5 space-y-1.5 border-t border-white/5 pt-2">
                                  {rest.matching_dishes.slice(0, 2).map((d) => (
                                    <div key={d.id} className="flex items-center justify-between gap-2 text-xs">
                                      <span className="truncate text-slate-200">
                                        {d.name}{" "}
                                        <span className="text-brand-300 font-semibold">₹{d.price.toFixed(0)}</span>
                                      </span>
                                      <button
                                        onClick={() => void handleQuickAddDish(d.id, d.name)}
                                        className="shrink-0 rounded-lg bg-brand-500/20 px-2 py-1 text-[10px] font-bold text-brand-300 hover:bg-brand-500 hover:text-white"
                                      >
                                        + Add
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Dish Cards */}
                    {cards.dishes && cards.dishes.length > 0 && (
                      <div className="mt-3 grid w-full gap-2.5 sm:grid-cols-2">
                        {cards.dishes.slice(0, 6).map((d) => (
                          <div
                            key={d.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-obsidian-900 p-3"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-white">{d.name}</p>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                <DietBadge diet={d.diet_type} jain={d.is_jain_friendly} compact />
                                <SpiceBadge level={d.spice_level} />
                              </div>
                              <p className="mt-1 text-xs font-bold text-brand-300">
                                ₹{d.price.toFixed(0)} · <span className="text-slate-400 font-normal">{d.prep_time_mins}m</span>
                              </p>
                            </div>
                            <button
                              onClick={() => void handleQuickAddDish(d.id, d.name)}
                              className="shrink-0 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-400"
                            >
                              Add
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Order Preview Confirmation Card */}
                    {cards.preview && (
                      <div className="mt-3 w-full max-w-md rounded-2xl border border-brand-500/40 bg-obsidian-900 p-4 shadow-glow">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-brand-400">
                            Order Preview
                          </span>
                          <span className="rounded bg-obsidian-800 px-2 py-0.5 text-[11px] font-mono text-slate-300">
                            {cards.preview.confirmation_id}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-bold text-white">
                          {cards.preview.restaurant?.name}
                        </p>
                        <div className="mt-2 space-y-1 text-xs text-slate-300">
                          {cards.preview.items.map((it) => (
                            <div key={it.id} className="flex justify-between">
                              <span>
                                {it.dish_name} × {it.quantity}
                              </span>
                              <span>₹{it.line_total.toFixed(2)}</span>
                            </div>
                          ))}
                        </div>
                        <div className="mt-2 border-t border-white/10 pt-2 flex justify-between text-sm font-bold text-white">
                          <span>Total</span>
                          <span className="text-brand-400">₹{cards.preview.total.toFixed(2)}</span>
                        </div>
                        {cards.preview.requires_high_value_confirm && (
                          <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-500/15 p-2 text-xs text-amber-200">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            High-value order (&gt; ₹2,000). Explicit confirmation required.
                          </div>
                        )}
                        <button
                          onClick={() => void handleConfirmPreview(cards.preview!)}
                          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-white transition hover:bg-emerald-400"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          YES, Confirm & Place Order
                        </button>
                      </div>
                    )}

                    {/* Placed Order Card */}
                    {cards.order && (
                      <Link
                        to={`/orders/${cards.order.id}`}
                        className="mt-3 block w-full max-w-md rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs transition hover:border-emerald-400"
                      >
                        <p className="font-bold text-emerald-300">
                          Order {cards.order.order_number} · {cards.order.status}
                        </p>
                        <p className="mt-1 text-slate-200">
                          Total ₹{cards.order.total.toFixed(2)} — Click to open live tracking →
                        </p>
                      </Link>
                    )}
                  </div>
                );
              })}

              {/* Streaming State */}
              {sending && (
                <div className="flex flex-col items-start">
                  {liveTools.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {liveTools.map((tc, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-obsidian-800 px-2.5 py-1 text-[11px] font-mono text-brand-300 ring-1 ring-brand-500/30"
                        >
                          {tc.status === "running" ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : tc.status === "error" ? (
                            <XCircle className="h-3 w-3 text-red-400" />
                          ) : (
                            <Wrench className="h-3 w-3 text-emerald-400" />
                          )}
                          {tc.name}
                        </span>
                      ))}
                    </div>
                  )}
                  {thinkingText && !streamingReply && (
                    <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-obsidian-800 px-4 py-2.5 text-xs text-slate-300">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-400" />
                      {thinkingText}
                    </div>
                  )}
                  {streamingReply && (
                    <div className="max-w-[90%] rounded-2xl rounded-tl-sm border border-white/10 bg-obsidian-800/90 px-4 py-3 text-sm leading-relaxed text-slate-100 whitespace-pre-wrap">
                      {streamingReply}
                      <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-brand-400 align-middle" />
                    </div>
                  )}
                </div>
              )}
              <div ref={endRef} />
            </div>
          )}
        </div>

        {/* Chat Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="border-t border-white/10 bg-obsidian-900/90 p-3 sm:p-4"
        >
          <div className="mx-auto flex max-w-3xl items-center gap-2.5">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              placeholder='Try: "Order something spicy under ₹300 that arrives in 30 minutes."'
              className="flex-1 rounded-xl border border-white/10 bg-obsidian-950 px-4 py-3 text-sm text-white placeholder-slate-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 text-white shadow-glow transition hover:from-brand-400 hover:to-brand-500 disabled:opacity-40"
              aria-label="Send message"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </div>
        </form>
      </main>

      {/* Right Live Shopping Cart Panel */}
      <aside className="hidden w-80 shrink-0 flex-col border-l border-white/10 bg-obsidian-900 xl:flex">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-brand-400" />
            <h2 className="font-display text-sm font-bold text-white">Live Cart</h2>
          </div>
          <span className="rounded-full bg-brand-500/20 px-2 py-0.5 text-[11px] font-bold text-brand-300">
            {cart.item_count} item(s)
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {cart.items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
              <ShoppingBag className="h-10 w-10 mb-2 opacity-40" />
              <p className="text-xs font-medium text-slate-400">Your cart is empty</p>
              <p className="mt-1 text-[11px]">Ask Genie to add dishes and watch this update live.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {cart.restaurant && (
                <div className="rounded-xl border border-white/10 bg-obsidian-950 p-3">
                  <p className="text-xs font-bold text-white">{cart.restaurant.name}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                    <Timer className="h-3 w-3" /> ~{cart.restaurant.avg_prep_time_mins} mins ·{" "}
                    {cart.restaurant.city}
                  </p>
                </div>
              )}

              <div className="space-y-2.5">
                {cart.items.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-white/10 bg-obsidian-800/70 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-white">{item.dish_name}</p>
                        <p className="text-[11px] text-brand-300 font-semibold">
                          ₹{item.line_total.toFixed(0)}
                        </p>
                      </div>
                      <button
                        onClick={() => void removeItem(item.id)}
                        className="text-slate-500 hover:text-red-400"
                        aria-label="Remove item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        onClick={() => void updateItem(item.id, Math.max(0, item.quantity - 1))}
                        className="flex h-6 w-6 items-center justify-center rounded-md bg-obsidian-950 text-slate-300 hover:text-white"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center text-xs font-bold text-white">{item.quantity}</span>
                      <button
                        onClick={() => void updateItem(item.id, item.quantity + 1)}
                        className="flex h-6 w-6 items-center justify-center rounded-md bg-obsidian-950 text-slate-300 hover:text-white"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {cart.items.length > 0 && (
          <div className="border-t border-white/10 bg-obsidian-950/70 p-4 space-y-2 text-xs">
            <div className="flex justify-between text-slate-400">
              <span>Subtotal</span>
              <span>₹{cart.subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Delivery</span>
              <span>₹{cart.delivery_fee.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Taxes (5%)</span>
              <span>₹{cart.tax.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t border-white/10 pt-2 text-sm font-bold text-white">
              <span>Total</span>
              <span className="text-brand-400">₹{cart.total.toFixed(2)}</span>
            </div>
            <Link
              to="/cart"
              className="mt-2 block w-full rounded-xl bg-brand-500 py-2.5 text-center text-xs font-bold text-white transition hover:bg-brand-400"
            >
              Review & Checkout →
            </Link>
          </div>
        )}
      </aside>
    </div>
  );
};
