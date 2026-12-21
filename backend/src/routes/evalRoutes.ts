import { Router } from "express";
import { z } from "zod";
import * as authService from "../services/authService";
import { asyncHandler } from "../utils/auth";
import { dietSchema } from "./authRoutes";

const evalTokenSchema = z.object({
  diet: dietSchema,
  allergens: z.array(z.string().max(64)).max(20).default([]),
  city: z.string().trim().min(1).max(100),
  budget: z.number().int().positive().max(1_000_000).default(500),
});

const router = Router();

/**
 * Unauthenticated evaluator provisioning contract.
 * Creates a fresh isolated eval user and returns { token, user }.
 */
router.post(
  "/api/eval/token",
  asyncHandler(async (req, res) => {
    const input = evalTokenSchema.parse(req.body);
    const result = await authService.createEvalUserToken(input);
    res.status(200).json(result);
  }),
);

export const evalRoutes = router;
