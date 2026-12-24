import { Router } from "express";
import { z } from "zod";
import { optionalAuth, requireAuth } from "../middleware/auth";
import * as cartService from "../services/cartService";
import * as orderService from "../services/orderService";
import * as restaurantService from "../services/restaurantService";
import { asyncHandler, HttpError } from "../utils/auth";
import { dietSchema } from "./authRoutes";

const spiceLevelSchema = z.enum(["mild", "medium", "spicy", "extra_spicy"]);

const strictBooleanQuery = z.preprocess((value) => {
  if (value === undefined || value === "") {
    return undefined;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    const lower = value.toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
  }
  return value;
}, z.boolean().optional());

const optionalFiniteNumber = (schema: z.ZodNumber) =>
  z.preprocess((value) => {
    if (value === undefined || value === "") {
      return undefined;
    }
    return value;
  }, z.coerce.number().pipe(schema).optional());

const searchRestaurantsQuerySchema = z
  .object({
    query: z.string().trim().max(120).optional(),
    city: z.string().trim().min(1).max(100).optional(),
    cuisine: z.string().trim().min(1).max(100).optional(),
    diet: dietSchema.optional(),
    veg: strictBooleanQuery,
    maxPrice: optionalFiniteNumber(z.number().int().positive().max(1_000_000)),
    minRating: optionalFiniteNumber(z.number().min(0).max(5)),
    spiceLevel: spiceLevelSchema.optional(),
    maxEtaMins: optionalFiniteNumber(z.number().int().positive().max(300)),
    isOpen: strictBooleanQuery,
    lat: optionalFiniteNumber(z.number().min(-90).max(90)),
    lng: optionalFiniteNumber(z.number().min(-180).max(180)),
    limit: optionalFiniteNumber(z.number().int().min(1).max(50)),
  })
  .strict();

const restaurantIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(100),
});

const menuQuerySchema = z
  .object({
    diet: dietSchema.optional(),
    maxPrice: optionalFiniteNumber(z.number().int().positive().max(1_000_000)),
    spiceLevel: spiceLevelSchema.optional(),
    category: z.string().trim().min(1).max(100).optional(),
    onlySafe: strictBooleanQuery,
    lat: optionalFiniteNumber(z.number().min(-90).max(90)),
    lng: optionalFiniteNumber(z.number().min(-180).max(180)),
  })
  .strict();

const addToCartSchema = z
  .object({
    dishId: z.string().trim().min(1).max(100),
    quantity: z.number().int().min(1).max(cartService.MAX_CART_ITEM_QUANTITY).default(1),
    replaceCart: z.boolean().default(false),
  })
  .strict();

const dishIdParamsSchema = z.object({
  dishId: z.string().trim().min(1).max(100),
});

const updateCartItemSchema = z
  .object({
    quantity: z.number().int().min(0).max(cartService.MAX_CART_ITEM_QUANTITY),
  })
  .strict();

const placeOrderSchema = z
  .object({
    confirmationId: z.string().trim().min(1).max(100),
    confirmHighValue: z.boolean().default(false),
    paymentMethod: z.enum(["UPI", "CARD", "COD"]).optional(),
  })
  .strict();

const orderIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(100),
});

function requireUser(user: Express.Request["user"]) {
  if (!user) {
    throw new HttpError(401, "UNAUTHORIZED", "Missing authenticated user");
  }
  return user;
}

const router = Router();

router.get(
  "/api/restaurants",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const filters = searchRestaurantsQuerySchema.parse(req.query);
    const result = await restaurantService.searchRestaurants(filters, req.user);
    res.status(200).json(result);
  }),
);

router.get(
  "/api/restaurants/:id/menu",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { id } = restaurantIdParamsSchema.parse(req.params);
    const filters = menuQuerySchema.parse(req.query);
    const result = await restaurantService.getRestaurantMenu(id, filters, req.user);
    res.status(200).json(result);
  }),
);

router.get(
  "/api/cart",
  requireAuth,
  asyncHandler(async (req, res) => {
    const cart = await cartService.getCart(requireUser(req.user));
    res.status(200).json(cart);
  }),
);

router.post(
  "/api/cart/items",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = addToCartSchema.parse(req.body);
    const cart = await cartService.addToCart(requireUser(req.user), input);
    res.status(200).json(cart);
  }),
);

router.patch(
  "/api/cart/items/:dishId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { dishId } = dishIdParamsSchema.parse(req.params);
    const { quantity } = updateCartItemSchema.parse(req.body);
    const cart = await cartService.updateCartItemQuantity(requireUser(req.user), dishId, quantity);
    res.status(200).json(cart);
  }),
);

router.delete(
  "/api/cart/items/:dishId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { dishId } = dishIdParamsSchema.parse(req.params);
    const cart = await cartService.removeCartItem(requireUser(req.user), dishId);
    res.status(200).json(cart);
  }),
);

router.delete(
  "/api/cart",
  requireAuth,
  asyncHandler(async (req, res) => {
    const cart = await cartService.clearCart(requireUser(req.user));
    res.status(200).json(cart);
  }),
);

router.post(
  "/api/orders/preview",
  requireAuth,
  asyncHandler(async (req, res) => {
    const preview = await orderService.previewOrder(requireUser(req.user));
    res.status(200).json(preview);
  }),
);

router.post(
  "/api/orders",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = placeOrderSchema.parse(req.body);
    const order = await orderService.placeOrder(requireUser(req.user), input);
    res.status(201).json(order);
  }),
);

router.get(
  "/api/orders",
  requireAuth,
  asyncHandler(async (req, res) => {
    const orders = await orderService.listOrders(requireUser(req.user));
    res.status(200).json({ count: orders.length, orders });
  }),
);

router.get(
  "/api/orders/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = orderIdParamsSchema.parse(req.params);
    const order = await orderService.getOrderById(requireUser(req.user), id);
    res.status(200).json(order);
  }),
);

router.post(
  "/api/orders/:id/advance",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = orderIdParamsSchema.parse(req.params);
    const order = await orderService.advanceOrderStep(requireUser(req.user), id);
    res.status(200).json(order);
  }),
);

router.post(
  "/api/orders/:id/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = orderIdParamsSchema.parse(req.params);
    const order = await orderService.cancelOrder(requireUser(req.user), id);
    res.status(200).json(order);
  }),
);

export const commerceRoutes = router;
