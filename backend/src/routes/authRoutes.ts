import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth";
import * as authService from "../services/authService";
import { asyncHandler, HttpError, isPasswordTooLong } from "../utils/auth";

export const dietSchema = z.enum(["veg", "jain", "eggetarian", "nonveg"]);

const signupSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z
    .string()
    .min(8)
    .refine((value) => !isPasswordTooLong(value), {
      message: "Password must not exceed 72 UTF-8 bytes",
    }),
  name: z.string().trim().min(1).max(120),
  city: z.string().trim().min(1).max(100),
  address: z.string().trim().min(1).max(300),
  diet: dietSchema.default("veg"),
  allergens: z.array(z.string().max(64)).max(20).default([]),
  budget: z.number().int().positive().max(1_000_000).default(500),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(200),
});

const googleLoginSchema = z
  .object({
    idToken: z.string().trim().min(10).max(5000),
  })
  .strict();

const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    city: z.string().trim().min(1).max(100).optional(),
    address: z.string().trim().min(1).max(300).optional(),
    diet: dietSchema.optional(),
    allergens: z.array(z.string().max(64)).max(20).optional(),
    budget: z.number().int().positive().max(1_000_000).optional(),
  })
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, {
    message: "At least one profile field must be provided",
  });

const router = Router();

router.post(
  "/api/auth/signup",
  asyncHandler(async (req, res) => {
    const input = signupSchema.parse(req.body);
    const result = await authService.signup(input);
    res.status(201).json(result);
  }),
);

router.post(
  "/api/auth/login",
  asyncHandler(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const result = await authService.login(input);
    res.status(200).json(result);
  }),
);

router.post(
  "/api/auth/google",
  asyncHandler(async (req, res) => {
    const input = googleLoginSchema.parse(req.body);
    const result = await authService.loginWithGoogle(input.idToken);
    res.status(200).json(result);
  }),
);

router.get(
  "/api/profile",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) {
      throw new HttpError(401, "UNAUTHORIZED", "Missing authenticated user");
    }
    const user = await authService.getProfile(req.user.id);
    res.status(200).json({ user });
  }),
);

router.patch(
  "/api/profile",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) {
      throw new HttpError(401, "UNAUTHORIZED", "Missing authenticated user");
    }
    const patch = updateProfileSchema.parse(req.body);
    const user = await authService.updateProfile(req.user.id, patch);
    res.status(200).json({ user });
  }),
);

export const authRoutes = router;
