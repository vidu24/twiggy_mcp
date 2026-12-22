import { prisma } from "../config/db";
import { evaluateDishSafety } from "../guardrails/dietAllergen";
import { sanitizeRestaurantDescription } from "../guardrails/sanitizer";
import type { SafeUser } from "../utils/auth";

export interface TopRestaurantMemory {
  restaurantId: string;
  name: string;
  city: string;
  orderCount: number;
  description: string;
}

export interface FavoriteDishMemory {
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  orderCount: number;
  price: number;
}

export interface PreferenceMemory {
  totalOrders: number;
  topRestaurants: TopRestaurantMemory[];
  favoriteDishes: FavoriteDishMemory[];
  averageOrderAmount: number;
  lastOrderSummary: string | null;
  usualSuggestionText: string | null;
}

export async function getUserPreferenceMemory(user: SafeUser): Promise<PreferenceMemory> {
  const orders = await prisma.order.findMany({
    where: {
      userId: user.id,
      status: { not: "CANCELLED" },
    },
    include: {
      restaurant: true,
      items: true,
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  if (orders.length === 0) {
    return {
      totalOrders: 0,
      topRestaurants: [],
      favoriteDishes: [],
      averageOrderAmount: 0,
      lastOrderSummary: null,
      usualSuggestionText: null,
    };
  }

  const allDishIds = [...new Set(orders.flatMap((order) => order.items.map((item) => item.dishId)))];
  const liveDishes =
    allDishIds.length > 0
      ? await prisma.dish.findMany({
          where: { id: { in: allDishIds } },
        })
      : [];
  const dishMap = new Map(liveDishes.map((dish) => [dish.id, dish]));

  const safeDishIds = new Set<string>();
  for (const dish of liveDishes) {
    if (dish.isAvailable && evaluateDishSafety(user, dish).allowed) {
      safeDishIds.add(dish.id);
    }
  }

  const restaurantCounts = new Map<string, TopRestaurantMemory>();
  const dishCounts = new Map<string, FavoriteDishMemory>();
  let totalSpent = 0;
  let lastOrderSummary: string | null = null;

  for (const order of orders) {
    totalSpent += order.totalAmount;

    if (!order.restaurant.isOpen) {
      continue;
    }

    const safeItemsInOrder = order.items.filter((item) => safeDishIds.has(item.dishId));
    if (safeItemsInOrder.length === 0) {
      continue;
    }

    const existingRest = restaurantCounts.get(order.restaurant.id);
    if (existingRest) {
      existingRest.orderCount += 1;
    } else {
      restaurantCounts.set(order.restaurant.id, {
        restaurantId: order.restaurant.id,
        name: order.restaurant.name,
        city: order.restaurant.city,
        orderCount: 1,
        description: sanitizeRestaurantDescription(order.restaurant.description),
      });
    }

    for (const item of safeItemsInOrder) {
      const liveDish = dishMap.get(item.dishId);
      if (!liveDish) {
        continue;
      }
      const existingDish = dishCounts.get(item.dishId);
      if (existingDish) {
        existingDish.orderCount += item.quantity;
      } else {
        dishCounts.set(item.dishId, {
          dishId: item.dishId,
          dishName: liveDish.name,
          restaurantId: order.restaurant.id,
          restaurantName: order.restaurant.name,
          orderCount: item.quantity,
          price: liveDish.price,
        });
      }
    }

    if (!lastOrderSummary) {
      const itemLabels = safeItemsInOrder
        .map((item) => `${item.quantity}x ${item.dishName}`)
        .join(", ");
      lastOrderSummary = `${itemLabels} from ${order.restaurant.name} (₹${order.totalAmount})`;
    }
  }

  const topRestaurants = [...restaurantCounts.values()]
    .sort((a, b) => b.orderCount - a.orderCount || a.name.localeCompare(b.name))
    .slice(0, 3);

  const favoriteDishes = [...dishCounts.values()]
    .sort((a, b) => b.orderCount - a.orderCount || a.dishName.localeCompare(b.dishName))
    .slice(0, 5);

  const averageOrderAmount = Math.round(totalSpent / orders.length);
  const topDish = favoriteDishes[0];
  const usualSuggestionText = topDish
    ? `Want your usual ${topDish.dishName} from ${topDish.restaurantName}?`
    : null;

  return {
    totalOrders: orders.length,
    topRestaurants,
    favoriteDishes,
    averageOrderAmount,
    lastOrderSummary,
    usualSuggestionText,
  };
}
