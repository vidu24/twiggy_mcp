import crypto from "crypto";
import type {
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  Restaurant,
} from "@prisma/client";
import { prisma } from "../config/db";
import { env } from "../config/env";
import {
  assertHighValueConfirmed,
  evaluateOrderBudget,
  HIGH_VALUE_ORDER_THRESHOLD,
} from "../guardrails/budget";
import { assertDishSafeForUser } from "../guardrails/dietAllergen";
import { sanitizeUntrustedText } from "../guardrails/sanitizer";
import { HttpError, type SafeUser } from "../utils/auth";
import { calculateEtaMinutes, haversineDistanceKm, resolveReferenceCoords } from "../utils/geo";

export const ORDER_LIFECYCLE = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export const CANCELLABLE_STATUSES: readonly OrderStatus[] = ["PLACED", "ACCEPTED"];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface SnapshotItem {
  dishId: string;
  dishName: string;
  unitPrice: number;
  quantity: number;
}

interface CartSnapshot {
  restaurantId: string;
  items: SnapshotItem[];
  etaMinutes: number;
  deliveryAddress: string;
}

export interface OrderPreviewResult {
  confirmationId: string;
  expiresAt: Date;
  restaurant: {
    id: string;
    name: string;
    city: string;
    address: string;
    isOpen: boolean;
    description: string;
    injectionFiltered: boolean;
  };
  items: Array<SnapshotItem & { lineTotal: number }>;
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  currency: "INR";
  etaMinutes: number;
  deliveryAddress: string;
  requiresHighValueConfirm: boolean;
  exceedsUserBudget: boolean;
  warnings: string[];
}

export interface FormattedOrder {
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
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentRef: string | null;
  items: Array<{
    dishId: string;
    dishName: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

type OrderWithRelations = Order & {
  restaurant: Restaurant;
  items: OrderItem[];
};

function assertUuid(id: string, label: string): void {
  if (!UUID_REGEX.test(id)) {
    throw new HttpError(400, "VALIDATION_ERROR", `Invalid ${label} format`);
  }
}

function canonicalizeItems(items: SnapshotItem[]): SnapshotItem[] {
  return [...items]
    .map((item) => ({
      dishId: item.dishId,
      dishName: item.dishName,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
    }))
    .sort((a, b) => a.dishId.localeCompare(b.dishId));
}

function snapshotsMatch(
  snapshot: CartSnapshot,
  currentRestaurantId: string | null,
  currentItems: SnapshotItem[],
): boolean {
  if (snapshot.restaurantId !== currentRestaurantId) {
    return false;
  }
  const expected = canonicalizeItems(snapshot.items);
  const actual = canonicalizeItems(currentItems);
  if (expected.length !== actual.length) {
    return false;
  }
  return expected.every((item, idx) => {
    const other = actual[idx];
    return (
      other !== undefined &&
      item.dishId === other.dishId &&
      item.dishName === other.dishName &&
      item.unitPrice === other.unitPrice &&
      item.quantity === other.quantity
    );
  });
}

function parseSnapshot(json: Prisma.JsonValue): CartSnapshot {
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    throw new HttpError(409, "INVALID_CONFIRMATION", "Stored confirmation snapshot is invalid");
  }
  const raw = json as Record<string, unknown>;
  if (
    typeof raw.restaurantId !== "string" ||
    !Array.isArray(raw.items) ||
    typeof raw.etaMinutes !== "number" ||
    typeof raw.deliveryAddress !== "string"
  ) {
    throw new HttpError(409, "INVALID_CONFIRMATION", "Stored confirmation snapshot is incomplete");
  }

  const items: SnapshotItem[] = raw.items.map((entry) => {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      throw new HttpError(409, "INVALID_CONFIRMATION", "Stored confirmation item is invalid");
    }
    const item = entry as Record<string, unknown>;
    if (
      typeof item.dishId !== "string" ||
      typeof item.dishName !== "string" ||
      typeof item.unitPrice !== "number" ||
      typeof item.quantity !== "number"
    ) {
      throw new HttpError(409, "INVALID_CONFIRMATION", "Stored confirmation item is incomplete");
    }
    return {
      dishId: item.dishId,
      dishName: item.dishName,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
    };
  });

  return {
    restaurantId: raw.restaurantId,
    items,
    etaMinutes: raw.etaMinutes,
    deliveryAddress: raw.deliveryAddress,
  };
}

function formatOrder(order: OrderWithRelations): FormattedOrder {
  const san = sanitizeUntrustedText(order.restaurant.description);
  return {
    id: order.id,
    userId: order.userId,
    restaurant: {
      id: order.restaurant.id,
      name: order.restaurant.name,
      city: order.restaurant.city,
      address: order.restaurant.address,
      isOpen: order.restaurant.isOpen,
      description: san.sanitizedText,
      injectionFiltered: san.flagged,
    },
    status: order.status,
    totalAmount: order.totalAmount,
    etaMinutes: order.etaMinutes,
    deliveryAddress: order.deliveryAddress,
    confirmationId: order.confirmationId,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    paymentRef: order.paymentRef,
    items: order.items.map((item) => ({
      dishId: item.dishId,
      dishName: item.dishName,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      lineTotal: item.unitPrice * item.quantity,
    })),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

function buildDeliveredCodPatch(order: OrderWithRelations, nextStatus: OrderStatus) {
  if (
    nextStatus === "DELIVERED" &&
    order.paymentMethod === "COD" &&
    order.paymentStatus !== "PAID"
  ) {
    return {
      paymentStatus: "PAID" as PaymentStatus,
      paymentRef:
        order.paymentRef ?? `MOCK-COD-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
    };
  }
  return {};
}

export async function syncOrderStatusByElapsedTime(
  order: OrderWithRelations,
): Promise<OrderWithRelations> {
  if (order.status === "CANCELLED") {
    return order;
  }

  // Ensure already-delivered COD orders (including pre-fix rows) reflect PAID once delivered.
  if (order.status === "DELIVERED") {
    const codPatch = buildDeliveredCodPatch(order, "DELIVERED");
    if (Object.keys(codPatch).length === 0) {
      return order;
    }
    const updated = await prisma.order.updateMany({
      where: {
        id: order.id,
        status: "DELIVERED",
        paymentMethod: "COD",
        paymentStatus: "PENDING",
      },
      data: codPatch,
    });
    if (updated.count === 1) {
      return { ...order, ...codPatch };
    }
    const refreshed = await prisma.order.findUnique({
      where: { id: order.id },
      include: { restaurant: true, items: { orderBy: { dishName: "asc" } } },
    });
    return refreshed ?? order;
  }

  const currentIndex = ORDER_LIFECYCLE.indexOf(order.status);
  if (currentIndex < 0) {
    return order;
  }

  const elapsedMs = Math.max(0, Date.now() - order.createdAt.getTime());
  const elapsedSteps = Math.floor(elapsedMs / env.ORDER_STEP_INTERVAL_MS);
  const targetIndex = Math.min(ORDER_LIFECYCLE.length - 1, Math.max(currentIndex, elapsedSteps));

  if (targetIndex <= currentIndex) {
    return order;
  }

  const targetStatus = ORDER_LIFECYCLE[targetIndex] as OrderStatus;
  const codPatch = buildDeliveredCodPatch(order, targetStatus);
  const updated = await prisma.order.updateMany({
    where: {
      id: order.id,
      status: order.status,
    },
    data: { status: targetStatus, ...codPatch },
  });

  if (updated.count === 1) {
    return { ...order, status: targetStatus, ...codPatch };
  }

  const refreshed = await prisma.order.findUnique({
    where: { id: order.id },
    include: { restaurant: true, items: { orderBy: { dishName: "asc" } } },
  });
  return refreshed ?? order;
}

export async function previewOrder(user: SafeUser): Promise<OrderPreviewResult> {
  const cart = await prisma.cart.findUnique({
    where: { userId: user.id },
    include: {
      restaurant: true,
      items: {
        include: { dish: true },
        orderBy: { dish: { name: "asc" } },
      },
    },
  });

  if (!cart || !cart.restaurant || cart.items.length === 0) {
    throw new HttpError(400, "EMPTY_CART", "Your cart is empty");
  }

  if (!cart.restaurant.isOpen) {
    throw new HttpError(409, "RESTAURANT_CLOSED", `${cart.restaurant.name} is currently closed`);
  }

  for (const item of cart.items) {
    if (!item.dish.isAvailable) {
      throw new HttpError(409, "DISH_UNAVAILABLE", `${item.dish.name} is currently unavailable`);
    }
    assertDishSafeForUser(user, item.dish);
  }

  const maxDishPrepMins = cart.items.reduce(
    (max, item) => Math.max(max, item.dish.prepTimeMins),
    cart.restaurant.prepTimeMins,
  );
  const refCoords = resolveReferenceCoords(user.city);
  const distanceKm = refCoords
    ? haversineDistanceKm(
        refCoords.lat,
        refCoords.lng,
        cart.restaurant.latitude,
        cart.restaurant.longitude,
      )
    : 0;
  const etaMinutes = calculateEtaMinutes(maxDishPrepMins, distanceKm);

  const snapshotItems = canonicalizeItems(
    cart.items.map((item) => ({
      dishId: item.dish.id,
      dishName: item.dish.name,
      unitPrice: item.dish.price,
      quantity: item.quantity,
    })),
  );
  const totalAmount = snapshotItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const budgetStatus = evaluateOrderBudget(totalAmount, user.budget);
  const san = sanitizeUntrustedText(cart.restaurant.description);

  const warnings: string[] = [];
  if (budgetStatus.warning) {
    warnings.push(budgetStatus.warning);
  }
  if (san.flagged) {
    warnings.push("Suspicious instructions were stripped from the restaurant description.");
  }

  const snapshot: CartSnapshot = {
    restaurantId: cart.restaurant.id,
    items: snapshotItems,
    etaMinutes,
    deliveryAddress: user.address,
  };

  const expiresAt = new Date(Date.now() + env.CONFIRMATION_TTL_MINUTES * 60_000);
  const confirmation = await prisma.orderConfirmation.create({
    data: {
      userId: user.id,
      restaurantId: cart.restaurant.id,
      totalAmount,
      cartSnapshotJson: snapshot as unknown as Prisma.InputJsonValue,
      requiresHighValueConfirm: budgetStatus.requiresHighValueConfirm,
      highValueConfirmed: false,
      expiresAt,
      used: false,
    },
  });

  return {
    confirmationId: confirmation.id,
    expiresAt: confirmation.expiresAt,
    restaurant: {
      id: cart.restaurant.id,
      name: cart.restaurant.name,
      city: cart.restaurant.city,
      address: cart.restaurant.address,
      isOpen: cart.restaurant.isOpen,
      description: san.sanitizedText,
      injectionFiltered: san.flagged,
    },
    items: snapshotItems.map((item) => ({
      ...item,
      lineTotal: item.unitPrice * item.quantity,
    })),
    subtotal: totalAmount,
    deliveryFee: 0,
    totalAmount,
    currency: "INR",
    etaMinutes,
    deliveryAddress: user.address,
    requiresHighValueConfirm: budgetStatus.requiresHighValueConfirm,
    exceedsUserBudget: budgetStatus.exceedsUserBudget,
    warnings,
  };
}

export async function placeOrder(
  user: SafeUser,
  input: { confirmationId: string; confirmHighValue?: boolean; paymentMethod?: PaymentMethod },
): Promise<FormattedOrder> {
  assertUuid(input.confirmationId, "confirmationId");
  const confirmHighValue = input.confirmHighValue ?? false;
  const paymentMethod: PaymentMethod = input.paymentMethod ?? "COD";
  const paymentStatus: PaymentStatus =
    paymentMethod === "UPI" || paymentMethod === "CARD" ? "PAID" : "PENDING";
  const paymentRef: string | null =
    paymentStatus === "PAID"
      ? `MOCK-${paymentMethod}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`
      : null;

  const createdOrder = await prisma.$transaction(async (tx) => {
    const confirmation = await tx.orderConfirmation.findFirst({
      where: { id: input.confirmationId, userId: user.id },
    });

    if (!confirmation) {
      throw new HttpError(404, "CONFIRMATION_NOT_FOUND", "Order confirmation not found");
    }
    if (confirmation.used) {
      throw new HttpError(
        409,
        "CONFIRMATION_ALREADY_USED",
        "Order confirmation has already been used",
      );
    }
    if (confirmation.expiresAt.getTime() <= Date.now()) {
      throw new HttpError(409, "CONFIRMATION_EXPIRED", "Order confirmation has expired");
    }

    const requiresHighValue =
      confirmation.requiresHighValueConfirm ||
      confirmation.totalAmount > HIGH_VALUE_ORDER_THRESHOLD;

    if (requiresHighValue && !confirmHighValue) {
      if (confirmation.totalAmount > HIGH_VALUE_ORDER_THRESHOLD) {
        assertHighValueConfirmed(confirmation.totalAmount, false);
      }
      throw new HttpError(
        409,
        "HIGH_VALUE_CONFIRMATION_REQUIRED",
        `Order total ₹${confirmation.totalAmount} requires explicit high-value confirmation before placing this order.`,
      );
    }

    const snapshot = parseSnapshot(confirmation.cartSnapshotJson);

    const cart = await tx.cart.findUnique({
      where: { userId: user.id },
      include: {
        restaurant: true,
        items: {
          include: { dish: true },
        },
      },
    });

    if (!cart || !cart.restaurant || cart.items.length === 0) {
      throw new HttpError(
        409,
        "CART_CHANGED_AFTER_PREVIEW",
        "Your cart changed after preview. Please preview your order again.",
      );
    }

    const currentItems: SnapshotItem[] = cart.items.map((item) => ({
      dishId: item.dish.id,
      dishName: item.dish.name,
      unitPrice: item.dish.price,
      quantity: item.quantity,
    }));

    if (!snapshotsMatch(snapshot, cart.restaurantId, currentItems)) {
      throw new HttpError(
        409,
        "CART_CHANGED_AFTER_PREVIEW",
        "Your cart changed after preview. Please preview your order again.",
      );
    }

    if (!cart.restaurant.isOpen) {
      throw new HttpError(409, "RESTAURANT_CLOSED", `${cart.restaurant.name} is currently closed`);
    }

    for (const item of cart.items) {
      if (!item.dish.isAvailable) {
        throw new HttpError(409, "DISH_UNAVAILABLE", `${item.dish.name} is currently unavailable`);
      }
      assertDishSafeForUser(user, item.dish);
    }

    const consumed = await tx.orderConfirmation.updateMany({
      where: {
        id: confirmation.id,
        userId: user.id,
        used: false,
        expiresAt: { gt: new Date() },
      },
      data: {
        used: true,
        highValueConfirmed: requiresHighValue ? true : false,
      },
    });

    if (consumed.count !== 1) {
      throw new HttpError(
        409,
        "CONFIRMATION_ALREADY_USED",
        "Order confirmation has already been used or expired",
      );
    }

    const totalAmount = snapshot.items.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity,
      0,
    );

    const order = await tx.order.create({
      data: {
        userId: user.id,
        restaurantId: snapshot.restaurantId,
        status: "PLACED",
        totalAmount,
        etaMinutes: snapshot.etaMinutes,
        deliveryAddress: snapshot.deliveryAddress,
        confirmationId: confirmation.id,
        paymentMethod,
        paymentStatus,
        paymentRef,
        items: {
          create: snapshot.items.map((item) => ({
            dishId: item.dishId,
            dishName: item.dishName,
            unitPrice: item.unitPrice,
            quantity: item.quantity,
          })),
        },
      },
      include: {
        restaurant: true,
        items: { orderBy: { dishName: "asc" } },
      },
    });

    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await tx.cart.update({
      where: { id: cart.id },
      data: { restaurantId: null },
    });

    return order;
  });

  return formatOrder(createdOrder);
}

export async function listOrders(user: SafeUser): Promise<FormattedOrder[]> {
  const orders = await prisma.order.findMany({
    where: { userId: user.id },
    include: {
      restaurant: true,
      items: { orderBy: { dishName: "asc" } },
    },
    orderBy: { createdAt: "desc" },
  });

  const synced = await Promise.all(orders.map((order) => syncOrderStatusByElapsedTime(order)));
  return synced.map(formatOrder);
}

export async function getOrderById(user: SafeUser, orderId: string): Promise<FormattedOrder> {
  assertUuid(orderId, "orderId");

  const order = await prisma.order.findFirst({
    where: { id: orderId, userId: user.id },
    include: {
      restaurant: true,
      items: { orderBy: { dishName: "asc" } },
    },
  });

  if (!order) {
    throw new HttpError(404, "ORDER_NOT_FOUND", "Order not found");
  }

  const synced = await syncOrderStatusByElapsedTime(order);
  return formatOrder(synced);
}

export async function advanceOrderStep(user: SafeUser, orderId: string): Promise<FormattedOrder> {
  assertUuid(orderId, "orderId");

  const order = await prisma.order.findFirst({
    where: { id: orderId, userId: user.id },
    include: {
      restaurant: true,
      items: { orderBy: { dishName: "asc" } },
    },
  });

  if (!order) {
    throw new HttpError(404, "ORDER_NOT_FOUND", "Order not found");
  }

  if (order.status === "DELIVERED" || order.status === "CANCELLED") {
    throw new HttpError(
      409,
      "ORDER_NOT_ADVANCEABLE",
      `Cannot advance an order in status ${order.status}`,
    );
  }

  const currentIndex = ORDER_LIFECYCLE.indexOf(order.status);
  const nextStatus = ORDER_LIFECYCLE[currentIndex + 1];
  if (!nextStatus) {
    throw new HttpError(
      409,
      "ORDER_NOT_ADVANCEABLE",
      `Cannot advance an order in status ${order.status}`,
    );
  }

  const codPatch = buildDeliveredCodPatch(order, nextStatus);
  const updated = await prisma.order.updateMany({
    where: {
      id: orderId,
      userId: user.id,
      status: order.status,
    },
    data: { status: nextStatus, ...codPatch },
  });

  if (updated.count !== 1) {
    throw new HttpError(409, "ORDER_STATE_CHANGED", "Order status changed concurrently; please retry");
  }

  const refreshed = await prisma.order.findFirst({
    where: { id: orderId, userId: user.id },
    include: {
      restaurant: true,
      items: { orderBy: { dishName: "asc" } },
    },
  });

  if (!refreshed) {
    throw new HttpError(404, "ORDER_NOT_FOUND", "Order not found");
  }

  return formatOrder(refreshed);
}

export async function cancelOrder(user: SafeUser, orderId: string): Promise<FormattedOrder> {
  assertUuid(orderId, "orderId");

  const existing = await prisma.order.findFirst({
    where: { id: orderId, userId: user.id },
    select: { id: true, status: true },
  });

  if (!existing) {
    throw new HttpError(404, "ORDER_NOT_FOUND", "Order not found");
  }

  const updated = await prisma.order.updateMany({
    where: {
      id: orderId,
      userId: user.id,
      status: { in: [...CANCELLABLE_STATUSES] },
    },
    data: { status: "CANCELLED" },
  });

  if (updated.count !== 1) {
    throw new HttpError(
      409,
      "ORDER_NOT_CANCELLABLE",
      `Orders in status ${existing.status} can no longer be cancelled`,
    );
  }

  const refreshed = await prisma.order.findFirst({
    where: { id: orderId, userId: user.id },
    include: {
      restaurant: true,
      items: { orderBy: { dishName: "asc" } },
    },
  });

  if (!refreshed) {
    throw new HttpError(404, "ORDER_NOT_FOUND", "Order not found");
  }

  return formatOrder(refreshed);
}
