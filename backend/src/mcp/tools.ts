import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { Prisma } from "@prisma/client";
import { z, ZodError } from "zod";
import {
  getCart,
  MAX_CART_ITEM_QUANTITY,
  mutateCartItem,
} from "../services/cartService";
import {
  cancelOrder,
  type FormattedOrder,
  getOrderById,
  listOrders,
  placeOrder,
  previewOrder,
} from "../services/orderService";
import { getRestaurantMenu, searchRestaurants } from "../services/restaurantService";
import { HttpError, type SafeUser } from "../utils/auth";

const dietSchema = z.enum(["veg", "jain", "eggetarian", "nonveg"]);
const spiceLevelSchema = z.enum(["mild", "medium", "spicy", "extra_spicy"]);
const orderStatusSchema = z.enum([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);

const paymentMethodSchema = z.enum(["UPI", "CARD", "COD"]);
const paymentStatusSchema = z.enum(["PENDING", "PAID"]);

const matchingDishOutputSchema = z.object({
  dishId: z.string(),
  restaurantId: z.string().optional(),
  name: z.string(),
  description: z.string(),
  price: z.number(),
  diet: dietSchema,
  jainFriendly: z.boolean(),
  spiceLevel: spiceLevelSchema,
  allergens: z.array(z.string()),
  prepTimeMins: z.number(),
  injectionFiltered: z.boolean(),
  eligibleForUser: z.boolean().optional(),
});

const restaurantSummaryOutputSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisines: z.array(z.string()),
  rating: z.number(),
  description: z.string(),
  address: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  prepTimeMins: z.number(),
  isOpen: z.boolean(),
  openingHours: z.string(),
  distanceKm: z.number().nullable(),
  etaMinutes: z.number().nullable(),
  injectionFiltered: z.boolean(),
  matchingDishes: z.array(matchingDishOutputSchema).optional(),
});

const menuDishOutputSchema = z.object({
  dishId: z.string(),
  restaurantId: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.string(),
  price: z.number(),
  diet: dietSchema,
  jainFriendly: z.boolean(),
  spiceLevel: spiceLevelSchema,
  allergens: z.array(z.string()),
  prepTimeMins: z.number(),
  isAvailable: z.boolean(),
  injectionFiltered: z.boolean(),
  eligibleForUser: z.boolean().optional(),
  dietViolation: z.boolean().optional(),
  allergenConflicts: z.array(z.string()).optional(),
  blockedReasons: z.array(z.string()).optional(),
});

const budgetStatusOutputSchema = z.object({
  totalAmount: z.number(),
  userBudget: z.number(),
  requiresHighValueConfirm: z.boolean(),
  exceedsUserBudget: z.boolean(),
  warning: z.string().optional(),
});

const cartOutputShape = {
  restaurant: z
    .object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      isOpen: z.boolean(),
      etaMinutes: z.number().nullable(),
      injectionFiltered: z.boolean(),
    })
    .nullable(),
  items: z.array(
    z.object({
      dishId: z.string(),
      name: z.string(),
      description: z.string(),
      price: z.number(),
      quantity: z.number(),
      lineTotal: z.number(),
      diet: dietSchema,
      jainFriendly: z.boolean(),
      spiceLevel: spiceLevelSchema,
      allergens: z.array(z.string()),
      prepTimeMins: z.number(),
      isAvailable: z.boolean(),
      eligibleForUser: z.boolean(),
      dietViolation: z.boolean(),
      allergenConflicts: z.array(z.string()),
      blockedReasons: z.array(z.string()),
    }),
  ),
  subtotal: z.number(),
  deliveryFee: z.number(),
  totalAmount: z.number(),
  budgetStatus: budgetStatusOutputSchema,
};

const orderRestaurantOutputSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  address: z.string(),
  isOpen: z.boolean(),
  description: z.string(),
  injectionFiltered: z.boolean(),
});

const orderItemOutputSchema = z.object({
  dishId: z.string(),
  dishName: z.string(),
  unitPrice: z.number(),
  quantity: z.number(),
  lineTotal: z.number(),
});

const formattedOrderOutputShape = {
  id: z.string(),
  userId: z.string(),
  restaurant: orderRestaurantOutputSchema,
  status: orderStatusSchema,
  totalAmount: z.number(),
  etaMinutes: z.number(),
  deliveryAddress: z.string(),
  confirmationId: z.string(),
  paymentMethod: paymentMethodSchema,
  paymentStatus: paymentStatusSchema,
  paymentRef: z.string().nullable(),
  items: z.array(orderItemOutputSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
};

const formattedOrderOutputSchema = z.object(formattedOrderOutputShape);

const previewOrderOutputShape = {
  confirmationId: z.string(),
  expiresAt: z.string(),
  restaurant: orderRestaurantOutputSchema,
  items: z.array(orderItemOutputSchema),
  subtotal: z.number(),
  deliveryFee: z.number(),
  totalAmount: z.number(),
  currency: z.literal("INR"),
  etaMinutes: z.number(),
  deliveryAddress: z.string(),
  requiresHighValueConfirm: z.boolean(),
  exceedsUserBudget: z.boolean(),
  warnings: z.array(z.string()),
};

type SerializedOrder = Omit<FormattedOrder, "createdAt" | "updatedAt"> & {
  createdAt: string;
  updatedAt: string;
};

function serializeOrder(order: FormattedOrder): SerializedOrder {
  return {
    ...order,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

function redactConnectionString(message: string): string {
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgresql://***");
}

function toToolError(error: unknown) {
  let code = "INTERNAL_ERROR";
  let statusCode = 500;
  let message = "Internal server error";

  if (error instanceof HttpError) {
    code = error.code;
    statusCode = error.statusCode;
    message = error.message;
  } else if (error instanceof ZodError) {
    code = "VALIDATION_ERROR";
    statusCode = 400;
    message = "Invalid tool arguments";
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      code = "CONFLICT";
      statusCode = 409;
      message = "Resource already exists";
    } else if (error.code === "P2025") {
      code = "NOT_FOUND";
      statusCode = 404;
      message = "Resource not found";
    }
  } else {
    const rawMessage = error instanceof Error ? error.message : String(error);
    console.error("MCP tool error:", redactConnectionString(rawMessage));
  }

  return {
    isError: true as const,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({ error: true, code, statusCode, message }),
      },
    ],
  };
}

async function runTool<T extends Record<string, unknown>>(fn: () => Promise<T>) {
  try {
    const result = await fn();
    return {
      content: [{ type: "text" as const, text: JSON.stringify(result) }],
      structuredContent: result,
    };
  } catch (error) {
    return toToolError(error);
  }
}

/**
 * Thin typed wrapper over `McpServer.registerTool`.
 * Keeps strict Zod v3 inference on handler `args` and preserves full runtime
 * input/output schemas while preventing TS 5.8 heap explosion on the SDK's
 * dual zod v3/v4 union generics.
 */
function registerTypedTool<TInput extends z.ZodRawShape>(
  server: McpServer,
  name: string,
  config: {
    description: string;
    inputSchema: TInput;
    outputSchema: z.ZodRawShape;
  },
  handler: (args: z.infer<z.ZodObject<TInput>>) => Promise<CallToolResult>,
): void {
  const register = server.registerTool.bind(server) as unknown as (
    toolName: string,
    toolConfig: {
      description: string;
      inputSchema: z.ZodRawShape;
      outputSchema: z.ZodRawShape;
    },
    toolHandler: (args: Record<string, unknown>) => Promise<CallToolResult>,
  ) => void;

  register(name, config, handler as (args: Record<string, unknown>) => Promise<CallToolResult>);
}

/**
 * Creates a fresh per-request MCP server bound to the authenticated user.
 * Registers the exact 8 required Twiggy tools — no extra tools or renames.
 */
export function createTwiggyMcpServer(user: SafeUser): McpServer {
  const server = new McpServer({
    name: "twiggy-mcp",
    version: "1.0.0",
  });

  registerTypedTool(
    server,
    "search_restaurants",
    {
      description:
        "Search restaurants for the authenticated user with diet, allergen, price, spice, rating, open-status, and ETA filters. Descriptions are sanitized server-side against prompt injection.",
      inputSchema: {
        query: z.string().trim().max(120).optional(),
        city: z.string().trim().min(1).max(100).optional(),
        cuisine: z.string().trim().min(1).max(100).optional(),
        diet: dietSchema.optional(),
        veg: z.boolean().optional(),
        maxPrice: z.number().int().positive().max(1_000_000).optional(),
        minRating: z.number().min(0).max(5).optional(),
        spiceLevel: spiceLevelSchema.optional(),
        maxEtaMins: z.number().int().positive().max(300).optional(),
        isOpen: z.boolean().optional(),
        lat: z.number().min(-90).max(90).optional(),
        lng: z.number().min(-180).max(180).optional(),
        limit: z.number().int().min(1).max(50).default(20),
      },
      outputSchema: {
        count: z.number(),
        totalMatched: z.number(),
        restaurants: z.array(restaurantSummaryOutputSchema),
      },
    },
    async (args) =>
      runTool(async () => {
        const result = await searchRestaurants(args, user);
        return { ...result };
      }),
  );

  registerTypedTool(
    server,
    "get_menu",
    {
      description:
        "Fetch a restaurant's menu with sanitized descriptions and per-user diet/allergen eligibility annotations. Set onlySafe=true to hide unavailable or restricted dishes.",
      inputSchema: {
        restaurantId: z.string().trim().min(1).max(100),
        diet: dietSchema.optional(),
        maxPrice: z.number().int().positive().max(1_000_000).optional(),
        spiceLevel: spiceLevelSchema.optional(),
        category: z.string().trim().min(1).max(100).optional(),
        onlySafe: z.boolean().default(false),
      },
      outputSchema: {
        restaurant: restaurantSummaryOutputSchema,
        dishCount: z.number(),
        dishes: z.array(menuDishOutputSchema),
      },
    },
    async (args) =>
      runTool(async () => {
        const result = await getRestaurantMenu(args.restaurantId, args, user);
        return { ...result };
      }),
  );

  registerTypedTool(
    server,
    "add_to_cart",
    {
      description:
        "Add, update quantity, remove (mode='set', quantity=0), or atomically swap (replaceDishId) a dish in the authenticated user's cart. Server enforces open-restaurant, availability, diet, and allergen guardrails before modifying the cart.",
      inputSchema: {
        dishId: z.string().trim().min(1).max(100),
        quantity: z.number().int().min(0).max(MAX_CART_ITEM_QUANTITY).default(1),
        mode: z.enum(["add", "set"]).default("add"),
        replaceCart: z.boolean().default(false),
        replaceDishId: z.string().trim().min(1).max(100).optional(),
      },
      outputSchema: cartOutputShape,
    },
    async (args) =>
      runTool(async () => {
        const cart = await mutateCartItem(user, args);
        return { ...cart };
      }),
  );

  registerTypedTool(
    server,
    "view_cart",
    {
      description:
        "View the authenticated user's current cart, itemized totals (deliveryFee=0), budget/high-value status, and diet/allergen eligibility checks.",
      inputSchema: {},
      outputSchema: cartOutputShape,
    },
    async () =>
      runTool(async () => {
        const cart = await getCart(user);
        return { ...cart };
      }),
  );

  registerTypedTool(
    server,
    "preview_order",
    {
      description:
        "Re-validate the user's cart (open restaurant, dish availability, current diet/allergens), compute ETA and high-value (> ₹2,000) status, and create a time-limited confirmationId required by place_order.",
      inputSchema: {},
      outputSchema: previewOrderOutputShape,
    },
    async () =>
      runTool(async () => {
        const preview = await previewOrder(user);
        return {
          ...preview,
          expiresAt: preview.expiresAt.toISOString(),
        };
      }),
  );

  registerTypedTool(
    server,
    "place_order",
    {
      description:
        "Place an order using a valid, unexpired, unused confirmationId owned by the authenticated user from preview_order. Orders above ₹2,000 require confirmHighValue=true. paymentMethod is optional and defaults to COD (UPI/CARD record a simulated demo PAID status).",
      inputSchema: {
        confirmationId: z.string().trim().min(1).max(100),
        confirmHighValue: z.boolean().default(false),
        paymentMethod: paymentMethodSchema.optional(),
      },
      outputSchema: formattedOrderOutputShape,
    },
    async (args) =>
      runTool(async () => {
        const order = await placeOrder(user, {
          confirmationId: args.confirmationId,
          confirmHighValue: args.confirmHighValue,
          paymentMethod: args.paymentMethod,
        });
        return { ...serializeOrder(order) };
      }),
  );

  registerTypedTool(
    server,
    "track_order",
    {
      description:
        "Track a specific order by orderId (owner-scoped) or list the authenticated user's orders with latestOrder when orderId is omitted. Status progresses automatically along PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED.",
      inputSchema: {
        orderId: z.string().trim().min(1).max(100).optional(),
      },
      outputSchema: {
        order: formattedOrderOutputSchema.optional(),
        latestOrder: formattedOrderOutputSchema.nullable().optional(),
        orders: z.array(formattedOrderOutputSchema),
      },
    },
    async (args) =>
      runTool(async () => {
        if (args.orderId) {
          const order = serializeOrder(await getOrderById(user, args.orderId));
          return { order, orders: [order] };
        }
        const orders = (await listOrders(user)).map(serializeOrder);
        return { latestOrder: orders[0] ?? null, orders };
      }),
  );

  registerTypedTool(
    server,
    "cancel_order",
    {
      description:
        "Cancel an order owned by the authenticated user if it is still in PLACED or ACCEPTED status.",
      inputSchema: {
        orderId: z.string().trim().min(1).max(100),
      },
      outputSchema: formattedOrderOutputShape,
    },
    async (args) =>
      runTool(async () => {
        const order = await cancelOrder(user, args.orderId);
        return { ...serializeOrder(order) };
      }),
  );

  return server;
}
