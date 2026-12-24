export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type SpiceLevel = "mild" | "medium" | "spicy" | "extra_spicy";
export type PaymentMethod = "UPI" | "CARD" | "COD";
export type PaymentStatus = "PENDING" | "PAID";
export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export const INDIAN_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export const COMMON_ALLERGENS = [
  "peanuts",
  "dairy",
  "gluten",
  "tree_nuts",
  "shellfish",
  "eggs",
  "soy",
  "sesame",
] as const;

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  diet: Diet;
  allergens: string[];
  budget: number;
  isEvalUser: boolean;
  createdAt: string;
}

export interface AuthResponse {
  token: string;
  user: SafeUser;
}

export interface BudgetStatus {
  totalAmount: number;
  userBudget: number;
  requiresHighValueConfirm: boolean;
  exceedsUserBudget: boolean;
  warning?: string;
}

export interface MatchingDish {
  dishId: string;
  restaurantId?: string;
  name: string;
  description: string;
  price: number;
  diet: Diet;
  jainFriendly: boolean;
  spiceLevel: SpiceLevel;
  allergens: string[];
  prepTimeMins: number;
  injectionFiltered: boolean;
  eligibleForUser?: boolean;
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisines: string[];
  rating: number;
  description: string;
  address: string;
  latitude: number;
  longitude: number;
  prepTimeMins: number;
  isOpen: boolean;
  openingHours: string;
  distanceKm: number | null;
  etaMinutes: number | null;
  injectionFiltered: boolean;
  matchingDishes?: MatchingDish[];
}

export interface MenuDish {
  dishId: string;
  restaurantId: string;
  name: string;
  description: string;
  category: string;
  price: number;
  diet: Diet;
  jainFriendly: boolean;
  spiceLevel: SpiceLevel;
  allergens: string[];
  prepTimeMins: number;
  isAvailable: boolean;
  injectionFiltered: boolean;
  eligibleForUser?: boolean;
  dietViolation?: boolean;
  allergenConflicts?: string[];
  blockedReasons?: string[];
}

export interface CartItem {
  dishId: string;
  name: string;
  description: string;
  price: number;
  quantity: number;
  lineTotal: number;
  diet: Diet;
  jainFriendly: boolean;
  spiceLevel: SpiceLevel;
  allergens: string[];
  prepTimeMins: number;
  isAvailable: boolean;
  eligibleForUser: boolean;
  dietViolation: boolean;
  allergenConflicts: string[];
  blockedReasons: string[];
}

export interface CartState {
  restaurant: {
    id: string;
    name: string;
    city: string;
    isOpen: boolean;
    etaMinutes: number | null;
    injectionFiltered: boolean;
  } | null;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  budgetStatus: BudgetStatus;
}

export interface OrderItem {
  dishId: string;
  dishName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface Order {
  id: string;
  userId: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    address: string;
    isOpen: boolean;
    description: string;
    injectionFiltered: boolean;
  };
  status: OrderStatus;
  totalAmount: number;
  etaMinutes: number;
  deliveryAddress: string;
  confirmationId: string;
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
  paymentRef?: string | null;
  items: OrderItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PreferenceMemory {
  totalOrders: number;
  topRestaurants: Array<{
    restaurantId: string;
    name: string;
    city: string;
    orderCount: number;
    description: string;
  }>;
  favoriteDishes: Array<{
    dishId: string;
    dishName: string;
    restaurantId: string;
    restaurantName: string;
    orderCount: number;
    price: number;
  }>;
  averageOrderAmount: number;
  lastOrderSummary: string | null;
  usualSuggestionText: string | null;
}

export interface ToolCallTraceEntry {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: "running" | "ok" | "error";
  ok?: boolean;
  durationMs?: number;
  summary?: string;
  data?: Record<string, unknown>;
}

export interface ChatUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  isFreeTierEstimate: boolean;
  latencyMs: number;
  provider: string;
  model: string;
}

export interface ChatSessionSummary {
  id: string;
  title: string;
  pendingConfirmationId: string | null;
  pendingTotalAmount: number | null;
  pendingHighValueWarned: boolean;
  createdAt: string;
  updatedAt: string;
  _count: { messages: number };
}

export interface ChatSessionDetail {
  id: string;
  title: string;
  pendingConfirmationId: string | null;
  pendingTotalAmount: number | null;
  pendingHighValueWarned: boolean;
  pendingCreatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PersistedChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolCallsJson: Array<{
    id: string;
    name: string;
    args: Record<string, unknown>;
    ok: boolean;
    durationMs: number;
    summary: string;
    data: Record<string, unknown>;
  }> | null;
  usageJson: ChatUsage | null;
  createdAt: string;
}

export interface OrderUpdateEvent {
  orderId: string;
  restaurantName: string;
  status: OrderStatus;
  etaMinutes: number;
  totalAmount: number;
  timestamp: string;
}

export interface TimelineMessage {
  id: string;
  role: "user" | "assistant" | "order_update";
  content: string;
  toolCalls: ToolCallTraceEntry[];
  usage?: ChatUsage | null;
  createdAt: string;
  isStreaming?: boolean;
  isError?: boolean;
  previewMeta?: {
    confirmationId: string;
    totalAmount: number;
    requiresHighValueConfirm: boolean;
  } | null;
  orderUpdate?: OrderUpdateEvent;
}
