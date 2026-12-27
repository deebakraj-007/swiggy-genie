import {
  Address,
  AuthResponse,
  CartData,
  Conversation,
  ChatMessage,
  Dish,
  Order,
  OrderPreview,
  PlatformStats,
  Restaurant,
  User,
} from "../types";

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const TOKEN_KEY = "twiggy_genie_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const raw = await res.text();
      if (raw.trim()) {
        const body = JSON.parse(raw);
        if (typeof body.detail === "string") {
          message = body.detail;
        } else if (body.detail && typeof body.detail === "object") {
          message = body.detail.message || JSON.stringify(body.detail);
          code = body.detail.code;
        } else if (body.message) {
          message = body.message;
        }
      } else if (res.status >= 500) {
        message = `Backend server unreachable or error (${res.status}). Make sure the FastAPI server is running on port 8000.`;
      }
    } catch {
      // keep default
    }
    throw new ApiError(message, res.status, code);
  }

  const text = await res.text();
  if (!text.trim()) {
    throw new ApiError(
      `Empty response from server (${res.status}). Make sure the backend API is running and VITE_API_BASE_URL is configured.`,
      res.status
    );
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError(
      `Unexpected non-JSON response from server (${res.status}). Check that VITE_API_BASE_URL points to the FastAPI backend.`,
      res.status
    );
  }
}

export const api = {
  health: () => request<{ status: string; gemini_configured: boolean; mcp_path: string; dataset_loaded: boolean; restaurants: number; dishes: number }>("/api/health"),
  stats: () => request<PlatformStats>("/api/stats"),
  filters: () => request<{ cities: string[]; cuisines: string[]; spice_levels: string[]; categories: string[]; diets: string[] }>("/api/meta/filters"),

  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    phone?: string;
    diet: string;
    allergens: string[];
    default_budget: number;
    city: string;
  }) => request<AuthResponse>("/api/auth/register", { method: "POST", body: JSON.stringify(payload) }),

  login: (payload: { email: string; password: string }) =>
    request<AuthResponse>("/api/auth/login", { method: "POST", body: JSON.stringify(payload) }),

  me: () => request<User>("/api/auth/me"),

  updateProfile: (payload: Partial<{
    full_name: string;
    phone: string;
    diet: string;
    allergens: string[];
    default_budget: number;
    city: string;
    addresses: Address[];
  }>) => request<User>("/api/profile", { method: "PUT", body: JSON.stringify(payload) }),

  addAddress: (payload: Omit<Address, "id">) =>
    request<User>("/api/profile/addresses", { method: "POST", body: JSON.stringify(payload) }),

  deleteAddress: (id: string) =>
    request<User>(`/api/profile/addresses/${id}`, { method: "DELETE" }),

  restaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "" && v !== null) sp.set(k, String(v));
    });
    const qs = sp.toString();
    return request<{ count: number; total_matching_restaurants?: number; restaurants: Restaurant[]; notice?: string }>(
      `/api/restaurants${qs ? `?${qs}` : ""}`
    );
  },

  restaurant: (id: number) => request<Restaurant>(`/api/restaurants/${id}`),

  menu: (id: number, params: Record<string, string | number | boolean | undefined> = {}) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "" && v !== null) sp.set(k, String(v));
    });
    const qs = sp.toString();
    return request<{
      restaurant: Restaurant;
      total_dishes: number;
      returned_dishes: number;
      hidden_due_to_safety_or_availability: number;
      dishes: Dish[];
    }>(`/api/restaurants/${id}/menu${qs ? `?${qs}` : ""}`);
  },

  cart: () => request<CartData>("/api/cart"),

  addToCart: (payload: { dish_id: number; quantity?: number; special_instructions?: string; replace_restaurant?: boolean }) =>
    request<CartData>("/api/cart/items", { method: "POST", body: JSON.stringify(payload) }),

  updateCartItem: (itemId: number, payload: { quantity: number; special_instructions?: string }) =>
    request<CartData>(`/api/cart/items/${itemId}`, { method: "PATCH", body: JSON.stringify(payload) }),

  removeCartItem: (itemId: number) =>
    request<CartData>(`/api/cart/items/${itemId}`, { method: "DELETE" }),

  clearCart: () => request<CartData>("/api/cart/clear", { method: "POST" }),

  orders: () => request<{ count: number; orders: Order[] }>("/api/orders"),

  order: (id: number) => request<Order>(`/api/orders/${id}`),

  previewOrder: (payload: { delivery_address?: Record<string, string>; special_instructions?: string } = {}) =>
    request<OrderPreview>("/api/orders/preview", { method: "POST", body: JSON.stringify(payload) }),

  placeOrder: (payload: {
    confirmation_id: string;
    user_confirmed: boolean;
    high_value_confirmed?: boolean;
    delivery_address?: Record<string, string>;
    special_instructions?: string;
  }) => request<Order>("/api/orders/place", { method: "POST", body: JSON.stringify(payload) }),

  cancelOrder: (id: number, reason = "Cancelled by user") =>
    request<Order>(`/api/orders/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) }),

  advanceOrder: (id: number) =>
    request<Order>(`/api/orders/${id}/advance`, { method: "POST" }),

  conversations: () => request<{ conversations: Conversation[] }>("/api/conversations"),

  createConversation: (title = "New Order Chat") =>
    request<Conversation>("/api/conversations", { method: "POST", body: JSON.stringify({ title }) }),

  deleteConversation: (id: number) =>
    request<{ ok: boolean }>(`/api/conversations/${id}`, { method: "DELETE" }),

  messages: (conversationId: number) =>
    request<{ conversation: Conversation; messages: ChatMessage[] }>(`/api/conversations/${conversationId}/messages`),
};

export interface StreamHandlers {
  onConversation?: (data: { conversation_id: number; title?: string }) => void;
  onThinking?: (data: { text: string }) => void;
  onToolCall?: (data: { name: string; args: Record<string, unknown> }) => void;
  onToolResult?: (data: { name: string; ok: boolean; summary?: string; result?: unknown }) => void;
  onToken?: (data: { text: string }) => void;
  onCartUpdate?: (cart: CartData) => void;
  onCards?: (data: { restaurants?: Restaurant[]; dishes?: Dish[]; preview?: OrderPreview; order?: Order }) => void;
  onDone?: (data: Record<string, unknown>) => void;
  onError?: (data: { message: string }) => void;
}

export async function streamChat(
  message: string,
  conversationId: number | null,
  handlers: StreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, conversation_id: conversationId }),
    signal,
  });

  if (!res.ok || !res.body) {
    let msg = `Chat request failed (${res.status})`;
    try {
      const b = await res.json();
      msg = typeof b.detail === "string" ? b.detail : msg;
    } catch {
      // ignore
    }
    handlers.onError?.({ message: msg });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";

    for (const chunk of chunks) {
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of chunk.split("\n")) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (!dataLines.length) continue;
      try {
        const data = JSON.parse(dataLines.join("\n"));
        if (eventName === "conversation") handlers.onConversation?.(data);
        else if (eventName === "thinking") handlers.onThinking?.(data);
        else if (eventName === "tool_call") handlers.onToolCall?.(data);
        else if (eventName === "tool_result") handlers.onToolResult?.(data);
        else if (eventName === "token") handlers.onToken?.(data);
        else if (eventName === "cart_update") handlers.onCartUpdate?.(data);
        else if (eventName === "cards") handlers.onCards?.(data);
        else if (eventName === "done") handlers.onDone?.(data);
        else if (eventName === "error") handlers.onError?.(data);
      } catch {
        // ignore malformed chunk
      }
    }
  }
}
