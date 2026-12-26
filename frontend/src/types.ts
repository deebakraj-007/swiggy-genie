export type DietType = "veg" | "nonveg" | "jain" | "eggetarian";

export interface Address {
  id?: string;
  label: string;
  line1: string;
  area: string;
  city: string;
  pincode: string;
  is_default: boolean;
}

export interface UserProfile {
  diet: DietType;
  allergens: string[];
  default_budget: number;
  city: string;
  addresses: Address[];
}

export interface User {
  id: number;
  email: string;
  full_name: string;
  phone?: string | null;
  is_eval_user: boolean;
  created_at: string;
  profile: UserProfile;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Dish {
  id: number;
  external_id?: string | null;
  restaurant_id: number;
  restaurant_name?: string | null;
  restaurant_is_open?: boolean | null;
  name: string;
  description: string;
  category: string;
  cuisine: string;
  price: number;
  diet_type: DietType | string;
  is_veg: boolean;
  is_jain_friendly: boolean;
  spice_level: string;
  allergens: string[];
  prep_time_mins: number;
  rating: number;
  is_available: boolean;
  image_url: string;
  tags: string[];
  eligible_for_user: boolean;
  ineligibility_reasons: string[];
  untrusted_data_flagged?: boolean;
}

export interface Restaurant {
  id: number;
  external_id?: string | null;
  name: string;
  description: string;
  cuisine: string;
  city: string;
  area: string;
  address: string;
  rating: number;
  avg_prep_time_mins: intLike;
  delivery_fee: number;
  min_order: number;
  is_open: boolean;
  is_veg_only: boolean;
  is_jain_available: boolean;
  image_url: string;
  tags: string[];
  dish_count?: number;
  matching_dishes?: Dish[];
  untrusted_data_flagged?: boolean;
}

type intLike = number;

export interface CartItem {
  id: number;
  dish_id: number;
  dish_name: string;
  price: number;
  unit_price: number;
  quantity: number;
  line_total: number;
  diet_type: string;
  is_veg: boolean;
  is_jain_friendly: boolean;
  spice_level: string;
  allergens: string[];
  image_url: string;
  special_instructions: string;
  eligible_for_user: boolean;
  ineligibility_reasons: string[];
}

export interface CartData {
  cart_id: number | null;
  restaurant: Restaurant | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  high_value_threshold?: number;
  requires_high_value_confirm: boolean;
  guardrail_issues: string[];
  snapshot_hash: string;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  ttl_seconds: number;
  restaurant: Restaurant;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  delivery_address: Record<string, string>;
  special_instructions: string;
  requires_high_value_confirm: boolean;
  warnings: string[];
  next_step: string;
}

export interface OrderItem {
  id: number;
  dish_id: number | null;
  dish_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  diet_type: string;
  allergens: string[];
}

export interface Order {
  id: number;
  order_number: string;
  user_id: number;
  status: string;
  restaurant: Restaurant | null;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  high_value_confirmed: boolean;
  delivery_address: Record<string, string>;
  special_instructions: string;
  status_history: Array<{ status: string; timestamp: string; note: string }>;
  placed_at: string;
  updated_at: string;
  cancelled_at?: string | null;
  items: OrderItem[];
  lifecycle_steps?: string[];
  current_step_index?: number;
  eta_mins?: number;
}

export interface ToolCallEvent {
  name: string;
  args: Record<string, unknown>;
  status?: "running" | "ok" | "error";
  summary?: string;
  result?: unknown;
}

export interface ChatMessage {
  id?: number;
  role: "user" | "assistant" | "tool" | "system";
  content: string;
  tool_calls?: ToolCallEvent[];
  metadata_json?: Record<string, unknown>;
  created_at?: string;
}

export interface Conversation {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
  message_count?: number;
}

export interface PlatformStats {
  restaurants: number;
  open_restaurants: number;
  dishes: number;
  veg_dishes: number;
  jain_dishes: number;
  cities: number;
  dataset_loaded: boolean;
}
