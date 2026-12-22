import type { Diet, SpiceLevel } from "@prisma/client";
import { prisma } from "../config/db";
import { evaluateOrderBudget, type OrderBudgetEvaluation } from "../guardrails/budget";
import { assertDishSafeForUser, evaluateDishSafety } from "../guardrails/dietAllergen";
import { sanitizeUntrustedText } from "../guardrails/sanitizer";
import { HttpError, type SafeUser } from "../utils/auth";
import { calculateEtaMinutes, haversineDistanceKm, resolveReferenceCoords } from "../utils/geo";

export const MAX_CART_ITEM_QUANTITY = 20;

export interface FormattedCartItem {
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

export interface FormattedCart {
  restaurant: {
    id: string;
    name: string;
    city: string;
    isOpen: boolean;
    etaMinutes: number | null;
    injectionFiltered: boolean;
  } | null;
  items: FormattedCartItem[];
  subtotal: number;
  deliveryFee: number;
  totalAmount: number;
  budgetStatus: OrderBudgetEvaluation;
}

export async function getCart(user: SafeUser): Promise<FormattedCart> {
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
    return {
      restaurant: null,
      items: [],
      subtotal: 0,
      deliveryFee: 0,
      totalAmount: 0,
      budgetStatus: evaluateOrderBudget(0, user.budget),
    };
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
  const etaMinutes = refCoords ? calculateEtaMinutes(maxDishPrepMins, distanceKm) : null;
  const restSanitized = sanitizeUntrustedText(cart.restaurant.description);

  const items: FormattedCartItem[] = cart.items.map((item) => {
    const safety = evaluateDishSafety(user, item.dish);
    const dishSanitized = sanitizeUntrustedText(item.dish.description);
    return {
      dishId: item.dish.id,
      name: item.dish.name,
      description: dishSanitized.sanitizedText,
      price: item.dish.price,
      quantity: item.quantity,
      lineTotal: item.dish.price * item.quantity,
      diet: item.dish.diet,
      jainFriendly: item.dish.jainFriendly,
      spiceLevel: item.dish.spiceLevel,
      allergens: item.dish.allergens,
      prepTimeMins: item.dish.prepTimeMins,
      isAvailable: item.dish.isAvailable,
      eligibleForUser: safety.allowed,
      dietViolation: safety.dietViolation,
      allergenConflicts: safety.allergenConflicts,
      blockedReasons: safety.reasons,
    };
  });

  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);

  return {
    restaurant: {
      id: cart.restaurant.id,
      name: cart.restaurant.name,
      city: cart.restaurant.city,
      isOpen: cart.restaurant.isOpen,
      etaMinutes,
      injectionFiltered: restSanitized.flagged,
    },
    items,
    subtotal,
    deliveryFee: 0,
    totalAmount: subtotal,
    budgetStatus: evaluateOrderBudget(subtotal, user.budget),
  };
}

export async function addToCart(
  user: SafeUser,
  input: { dishId: string; quantity?: number; replaceCart?: boolean },
): Promise<FormattedCart> {
  const quantity = input.quantity ?? 1;
  const replaceCart = input.replaceCart ?? false;

  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_CART_ITEM_QUANTITY) {
    throw new HttpError(
      400,
      "INVALID_QUANTITY",
      `Quantity must be an integer between 1 and ${MAX_CART_ITEM_QUANTITY}`,
    );
  }

  const dish = await prisma.dish.findUnique({
    where: { id: input.dishId },
    include: { restaurant: true },
  });

  if (!dish) {
    throw new HttpError(404, "DISH_NOT_FOUND", "Dish not found");
  }
  if (!dish.isAvailable) {
    throw new HttpError(409, "DISH_UNAVAILABLE", `${dish.name} is currently unavailable`);
  }
  if (!dish.restaurant.isOpen) {
    throw new HttpError(409, "RESTAURANT_CLOSED", `${dish.restaurant.name} is currently closed`);
  }

  assertDishSafeForUser(user, dish);

  await prisma.$transaction(async (tx) => {
    let cart = await tx.cart.findUnique({
      where: { userId: user.id },
      include: { items: true },
    });

    if (!cart) {
      cart = await tx.cart.create({
        data: { userId: user.id, restaurantId: dish.restaurantId },
        include: { items: true },
      });
    } else if (cart.restaurantId && cart.restaurantId !== dish.restaurantId) {
      if (cart.items.length > 0 && !replaceCart) {
        throw new HttpError(
          409,
          "DIFFERENT_RESTAURANT",
          "Your cart already contains items from another restaurant. Pass replaceCart: true to switch restaurants.",
        );
      }
      if (cart.items.length > 0) {
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      }
      cart = await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: dish.restaurantId },
        include: { items: true },
      });
    } else if (!cart.restaurantId) {
      cart = await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: dish.restaurantId },
        include: { items: true },
      });
    }

    const existingItem = await tx.cartItem.findUnique({
      where: { cartId_dishId: { cartId: cart.id, dishId: dish.id } },
    });

    if (existingItem) {
      const nextQuantity = existingItem.quantity + quantity;
      if (nextQuantity > MAX_CART_ITEM_QUANTITY) {
        throw new HttpError(
          400,
          "MAX_QUANTITY_EXCEEDED",
          `Quantity for ${dish.name} cannot exceed ${MAX_CART_ITEM_QUANTITY}`,
        );
      }
      await tx.cartItem.update({
        where: { id: existingItem.id },
        data: { quantity: nextQuantity },
      });
    } else {
      await tx.cartItem.create({
        data: {
          cartId: cart.id,
          dishId: dish.id,
          quantity,
        },
      });
    }
  });

  return getCart(user);
}

export async function updateCartItemQuantity(
  user: SafeUser,
  dishId: string,
  quantity: number,
): Promise<FormattedCart> {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_CART_ITEM_QUANTITY) {
    throw new HttpError(
      400,
      "INVALID_QUANTITY",
      `Quantity must be an integer between 0 and ${MAX_CART_ITEM_QUANTITY}`,
    );
  }

  await prisma.$transaction(async (tx) => {
    const cart = await tx.cart.findUnique({
      where: { userId: user.id },
      include: { items: true },
    });

    if (!cart) {
      throw new HttpError(404, "CART_ITEM_NOT_FOUND", "Item is not in your cart");
    }

    const existingItem = cart.items.find((item) => item.dishId === dishId);
    if (!existingItem) {
      throw new HttpError(404, "CART_ITEM_NOT_FOUND", "Item is not in your cart");
    }

    if (quantity === 0) {
      await tx.cartItem.delete({ where: { id: existingItem.id } });
      if (cart.items.length === 1) {
        await tx.cart.update({
          where: { id: cart.id },
          data: { restaurantId: null },
        });
      }
      return;
    }

    const dish = await tx.dish.findUnique({
      where: { id: dishId },
      include: { restaurant: true },
    });

    if (!dish) {
      throw new HttpError(404, "DISH_NOT_FOUND", "Dish not found");
    }
    if (!dish.isAvailable) {
      throw new HttpError(409, "DISH_UNAVAILABLE", `${dish.name} is currently unavailable`);
    }
    if (!dish.restaurant.isOpen) {
      throw new HttpError(409, "RESTAURANT_CLOSED", `${dish.restaurant.name} is currently closed`);
    }

    assertDishSafeForUser(user, dish);

    await tx.cartItem.update({
      where: { id: existingItem.id },
      data: { quantity },
    });
  });

  return getCart(user);
}

export async function removeCartItem(user: SafeUser, dishId: string): Promise<FormattedCart> {
  return updateCartItemQuantity(user, dishId, 0);
}

export async function clearCart(user: SafeUser): Promise<FormattedCart> {
  await prisma.$transaction(async (tx) => {
    const cart = await tx.cart.findUnique({ where: { userId: user.id } });
    if (!cart) {
      return;
    }
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await tx.cart.update({
      where: { id: cart.id },
      data: { restaurantId: null },
    });
  });

  return getCart(user);
}

export interface MutateCartItemInput {
  dishId: string;
  quantity?: number;
  mode?: "add" | "set";
  replaceCart?: boolean;
  replaceDishId?: string;
}

/**
 * Atomic cart mutation helper shared by the MCP `add_to_cart` tool.
 * Supports add, set-quantity, remove (mode="set", quantity=0), and atomic swaps (replaceDishId).
 * Always validates the incoming dish (exists, available, open, diet/allergen safe) BEFORE
 * removing `replaceDishId` so a blocked swap never wipes out an existing safe item.
 */
export async function mutateCartItem(
  user: SafeUser,
  input: MutateCartItemInput,
): Promise<FormattedCart> {
  const mode = input.mode ?? "add";
  const quantity = input.quantity ?? 1;
  const replaceCart = input.replaceCart ?? false;
  const replaceDishId = input.replaceDishId?.trim() || undefined;

  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_CART_ITEM_QUANTITY) {
    throw new HttpError(
      400,
      "INVALID_QUANTITY",
      `Quantity must be an integer between 0 and ${MAX_CART_ITEM_QUANTITY}`,
    );
  }

  if (mode === "add" && quantity < 1) {
    throw new HttpError(
      400,
      "INVALID_QUANTITY",
      `Quantity must be an integer between 1 and ${MAX_CART_ITEM_QUANTITY} when mode is "add"`,
    );
  }

  if (mode === "set" && quantity === 0) {
    if (replaceDishId) {
      throw new HttpError(
        400,
        "INVALID_MUTATION",
        "replaceDishId cannot be used when removing an item with quantity 0",
      );
    }
    return updateCartItemQuantity(user, input.dishId, 0);
  }

  // Validate new dish completely before entering mutation / touching replaceDishId.
  const dish = await prisma.dish.findUnique({
    where: { id: input.dishId },
    include: { restaurant: true },
  });

  if (!dish) {
    throw new HttpError(404, "DISH_NOT_FOUND", "Dish not found");
  }
  if (!dish.isAvailable) {
    throw new HttpError(409, "DISH_UNAVAILABLE", `${dish.name} is currently unavailable`);
  }
  if (!dish.restaurant.isOpen) {
    throw new HttpError(409, "RESTAURANT_CLOSED", `${dish.restaurant.name} is currently closed`);
  }

  assertDishSafeForUser(user, dish);

  await prisma.$transaction(async (tx) => {
    let cart = await tx.cart.findUnique({
      where: { userId: user.id },
      include: { items: true },
    });

    if (!cart) {
      if (replaceDishId && replaceDishId !== dish.id) {
        throw new HttpError(404, "CART_ITEM_NOT_FOUND", "Dish to replace is not in your cart");
      }
      cart = await tx.cart.create({
        data: { userId: user.id, restaurantId: dish.restaurantId },
        include: { items: true },
      });
    }

    const swappingDistinct = Boolean(replaceDishId && replaceDishId !== dish.id);
    const replaceItem = swappingDistinct
      ? cart.items.find((item) => item.dishId === replaceDishId)
      : undefined;

    if (swappingDistinct && !replaceItem) {
      throw new HttpError(404, "CART_ITEM_NOT_FOUND", "Dish to replace is not in your cart");
    }

    const remainingItems = swappingDistinct
      ? cart.items.filter((item) => item.dishId !== replaceDishId)
      : cart.items;

    let clearedForReplaceCart = false;
    if (cart.restaurantId && cart.restaurantId !== dish.restaurantId) {
      if (remainingItems.length > 0 && !replaceCart) {
        throw new HttpError(
          409,
          "DIFFERENT_RESTAURANT",
          "Your cart already contains items from another restaurant. Pass replaceCart: true to switch restaurants.",
        );
      }
      if (remainingItems.length > 0 && replaceCart) {
        clearedForReplaceCart = true;
      }
    }

    const existingTarget = clearedForReplaceCart
      ? undefined
      : remainingItems.find((item) => item.dishId === dish.id);

    const nextQuantity =
      existingTarget && mode === "add" ? existingTarget.quantity + quantity : quantity;

    if (nextQuantity > MAX_CART_ITEM_QUANTITY) {
      throw new HttpError(
        400,
        "MAX_QUANTITY_EXCEEDED",
        `Quantity for ${dish.name} cannot exceed ${MAX_CART_ITEM_QUANTITY}`,
      );
    }

    // All checks passed — perform deletions and updates atomically.
    if (clearedForReplaceCart) {
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    } else if (replaceItem) {
      await tx.cartItem.delete({ where: { id: replaceItem.id } });
    }

    if (cart.restaurantId !== dish.restaurantId) {
      await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: dish.restaurantId },
      });
    }

    if (existingTarget) {
      await tx.cartItem.update({
        where: { id: existingTarget.id },
        data: { quantity: nextQuantity },
      });
    } else {
      await tx.cartItem.create({
        data: {
          cartId: cart.id,
          dishId: dish.id,
          quantity: nextQuantity,
        },
      });
    }
  });

  return getCart(user);
}
