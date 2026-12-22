import { HttpError } from "../utils/auth";

export const HIGH_VALUE_ORDER_THRESHOLD = 2000;

export interface OrderBudgetEvaluation {
  totalAmount: number;
  userBudget: number;
  requiresHighValueConfirm: boolean;
  exceedsUserBudget: boolean;
  warning?: string;
}

export function evaluateOrderBudget(
  totalAmount: number,
  userBudget: number,
): OrderBudgetEvaluation {
  const requiresHighValueConfirm = totalAmount > HIGH_VALUE_ORDER_THRESHOLD;
  const exceedsUserBudget = totalAmount > userBudget;

  const warnings: string[] = [];
  if (requiresHighValueConfirm) {
    warnings.push(
      `Order total ₹${totalAmount} exceeds ₹${HIGH_VALUE_ORDER_THRESHOLD} and requires explicit high-value confirmation.`,
    );
  }
  if (exceedsUserBudget) {
    warnings.push(`Order total ₹${totalAmount} exceeds your configured budget of ₹${userBudget}.`);
  }

  return {
    totalAmount,
    userBudget,
    requiresHighValueConfirm,
    exceedsUserBudget,
    ...(warnings.length > 0 ? { warning: warnings.join(" ") } : {}),
  };
}

export function assertHighValueConfirmed(totalAmount: number, confirmed = false): void {
  if (totalAmount > HIGH_VALUE_ORDER_THRESHOLD && !confirmed) {
    throw new HttpError(
      409,
      "HIGH_VALUE_CONFIRMATION_REQUIRED",
      `Order total ₹${totalAmount} exceeds ₹${HIGH_VALUE_ORDER_THRESHOLD}. Explicit high-value confirmation is required before placing this order.`,
    );
  }
}
